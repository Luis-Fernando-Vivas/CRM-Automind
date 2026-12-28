/**
 * Post-procesos en SQL tras cada importación. Todos son idempotentes.
 */
import type postgres from "postgres";
import { ALL, COUNTRY_META, isPais, type Scope } from "@/lib/country";
import { buildScoreSql, DEFAULT_SCORE_WEIGHTS, scoreWeightsSchema, type ScoreWeights } from "@/lib/scoring";

type Sql = postgres.Sql | postgres.TransactionSql;

/**
 * Inferencia de ciudad para filas sin ciudad, aprendiendo de las filas que sí la tienen:
 *  1. Por FSA urbano (segundo carácter ≠ "0"): ciudad modal del FSA si concentra ≥ 60 % y hay ≥ 3 muestras.
 *  2. Por geolocalización: ciudad modal en la celda de ~5 km (0,05°) que contiene el punto, con ≥ 2 muestras.
 *  3. Por geolocalización ampliada: ciudad modal en el vecindario 3×3 de celdas (~15 km).
 * Los FSA rurales ("T0H", "V0N"…) abarcan muchos pueblos, por eso solo se infieren por coordenadas.
 */
export async function inferCities(sql: Sql): Promise<{ byPostal: number; byGeo: number; byGeoWide: number; remaining: number }> {
  // Reinicia inferencias previas para recalcular con el modelo actualizado
  await sql`UPDATE leads SET ciudad = NULL, ciudad_origen = NULL WHERE ciudad_origen IN ('postal', 'geo')`;

  const byPostal = await sql`
    WITH stats AS (
      SELECT provincia, fsa, ciudad, count(*) AS n,
             sum(count(*)) OVER (PARTITION BY provincia, fsa) AS total,
             row_number() OVER (PARTITION BY provincia, fsa ORDER BY count(*) DESC, ciudad) AS rk
      FROM leads
      WHERE ciudad_origen = 'original' AND fsa IS NOT NULL AND substr(fsa, 2, 1) <> '0'
      GROUP BY provincia, fsa, ciudad
    ), best AS (
      SELECT provincia, fsa, ciudad FROM stats WHERE rk = 1 AND total >= 3 AND n::float / total >= 0.6
    )
    UPDATE leads l SET ciudad = b.ciudad, ciudad_origen = 'postal'
    FROM best b
    WHERE l.ciudad IS NULL AND l.provincia = b.provincia AND l.fsa = b.fsa`;

  const byGeo = await sql`
    WITH cells AS (
      SELECT provincia, floor(lat / 0.05)::int AS cy, floor(lon / 0.05)::int AS cx, ciudad, count(*) AS n,
             row_number() OVER (PARTITION BY provincia, floor(lat / 0.05)::int, floor(lon / 0.05)::int ORDER BY count(*) DESC, ciudad) AS rk
      FROM leads
      WHERE ciudad_origen = 'original' AND lat IS NOT NULL
      GROUP BY provincia, cy, cx, ciudad
    )
    UPDATE leads l SET ciudad = c.ciudad, ciudad_origen = 'geo'
    FROM cells c
    WHERE l.ciudad IS NULL AND l.lat IS NOT NULL AND c.rk = 1 AND c.n >= 2
      AND l.provincia = c.provincia AND floor(l.lat / 0.05)::int = c.cy AND floor(l.lon / 0.05)::int = c.cx`;

  const byGeoWide = await sql`
    WITH base AS (
      SELECT provincia, floor(lat / 0.05)::int AS cy, floor(lon / 0.05)::int AS cx, ciudad, count(*) AS n
      FROM leads WHERE ciudad_origen = 'original' AND lat IS NOT NULL
      GROUP BY provincia, cy, cx, ciudad
    ), targets AS (
      SELECT DISTINCT provincia, floor(lat / 0.05)::int AS cy, floor(lon / 0.05)::int AS cx
      FROM leads WHERE ciudad IS NULL AND lat IS NOT NULL
    ), ranked AS (
      SELECT t.provincia, t.cy, t.cx, b.ciudad, sum(b.n) AS n,
             row_number() OVER (PARTITION BY t.provincia, t.cy, t.cx ORDER BY sum(b.n) DESC, b.ciudad) AS rk
      FROM targets t
      JOIN base b ON b.provincia = t.provincia AND b.cy BETWEEN t.cy - 1 AND t.cy + 1 AND b.cx BETWEEN t.cx - 1 AND t.cx + 1
      GROUP BY t.provincia, t.cy, t.cx, b.ciudad
    )
    UPDATE leads l SET ciudad = r.ciudad, ciudad_origen = 'geo'
    FROM ranked r
    WHERE l.ciudad IS NULL AND l.lat IS NOT NULL AND r.rk = 1 AND r.n >= 2
      AND l.provincia = r.provincia AND floor(l.lat / 0.05)::int = r.cy AND floor(l.lon / 0.05)::int = r.cx`;

  const [rem] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM leads WHERE ciudad IS NULL`;
  return { byPostal: byPostal.count, byGeo: byGeo.count, byGeoWide: byGeoWide.count, remaining: rem?.n ?? 0 };
}

/** Grupos mayores que este tamaño se consideran cadenas/franquicias, no duplicados. */
export const MAX_DUPLICATE_GROUP = 6;

/**
 * Detecta duplicados probables (mismo email, mismo teléfono, o mismo nombre+dirección normalizados).
 * No borra nada: crea grupos en `duplicate_groups` y marca `leads.duplicate_group_id`.
 * Respeta las decisiones previas (grupos "confirmado"/"descartado" conservan su estado).
 */
export interface DuplicateSummary {
  groups: number;
  leads: number;
  byReason: Record<string, number>;
  chainsSkipped: number;
}

export function detectDuplicates(db: postgres.Sql): Promise<DuplicateSummary> {
  // La tabla temporal necesita una única conexión y transacción.
  return db.begin((tx) => detectDuplicatesTx(tx)) as Promise<DuplicateSummary>;
}

async function detectDuplicatesTx(sql: postgres.TransactionSql): Promise<DuplicateSummary> {
  await sql`
    CREATE TEMP TABLE IF NOT EXISTS _dup_candidates (reason text, match_key text, lead_id int) ON COMMIT DROP`;
  await sql`TRUNCATE _dup_candidates`;

  await sql`
    INSERT INTO _dup_candidates (reason, match_key, lead_id)
    SELECT 'email', email, id FROM leads WHERE email IS NOT NULL
    UNION ALL
    SELECT 'telefono', telefono_e164, id FROM leads WHERE telefono_e164 IS NOT NULL
    UNION ALL
    SELECT 'nombre_direccion',
           regexp_replace(lower(f_unaccent(nombre)), '[^a-z0-9]+', '', 'g') || '|' ||
           regexp_replace(lower(f_unaccent(direccion)), '[^a-z0-9]+', '', 'g'),
           id
    FROM leads WHERE direccion IS NOT NULL AND length(direccion) > 3`;

  const [chains] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM (
      SELECT 1 FROM _dup_candidates GROUP BY reason, match_key HAVING count(*) > ${MAX_DUPLICATE_GROUP}
    ) x`;

  // Upsert de grupos válidos (2..MAX), conservando el estado de revisión existente
  await sql`
    INSERT INTO duplicate_groups (reason, match_key, size)
    SELECT reason, match_key, count(*) FROM _dup_candidates
    GROUP BY reason, match_key HAVING count(*) BETWEEN 2 AND ${MAX_DUPLICATE_GROUP}
    ON CONFLICT (reason, match_key) DO UPDATE SET size = EXCLUDED.size`;

  // Elimina grupos pendientes que ya no se cumplen
  await sql`
    DELETE FROM duplicate_groups g
    WHERE g.status = 'pendiente' AND NOT EXISTS (
      SELECT 1 FROM _dup_candidates c WHERE c.reason = g.reason AND c.match_key = g.match_key
      GROUP BY c.reason, c.match_key HAVING count(*) BETWEEN 2 AND ${MAX_DUPLICATE_GROUP}
    )`;

  await sql`DELETE FROM lead_duplicates`;
  await sql`
    INSERT INTO lead_duplicates (group_id, lead_id)
    SELECT g.id, c.lead_id FROM _dup_candidates c
    JOIN duplicate_groups g ON g.reason = c.reason AND g.match_key = c.match_key
    ON CONFLICT DO NOTHING`;

  await sql`UPDATE leads SET duplicate_group_id = NULL, duplicate_status = NULL WHERE duplicate_group_id IS NOT NULL`;
  await sql`
    UPDATE leads l SET duplicate_group_id = x.group_id, duplicate_status = x.status
    FROM (
      SELECT DISTINCT ON (ld.lead_id) ld.lead_id, g.id AS group_id, g.status
      FROM lead_duplicates ld JOIN duplicate_groups g ON g.id = ld.group_id
      ORDER BY ld.lead_id, (g.status = 'pendiente') DESC, g.id
    ) x
    WHERE l.id = x.lead_id`;

  const byReasonRows = await sql<{ reason: string; n: number }[]>`SELECT reason, count(*)::int AS n FROM duplicate_groups GROUP BY reason`;
  const [totals] = await sql<{ groups: number; leads: number }[]>`
    SELECT (SELECT count(*)::int FROM duplicate_groups) AS groups,
           (SELECT count(*)::int FROM leads WHERE duplicate_group_id IS NOT NULL) AS leads`;

  return {
    groups: totals?.groups ?? 0,
    leads: totals?.leads ?? 0,
    byReason: Object.fromEntries(byReasonRows.map((r) => [r.reason, r.n])),
    chainsSkipped: chains?.n ?? 0,
  };
}

export async function getScoreWeights(sql: Sql): Promise<ScoreWeights> {
  const [row] = await sql<{ value: unknown }[]>`SELECT value FROM settings WHERE key = 'score_weights'`;
  const parsed = scoreWeightsSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : DEFAULT_SCORE_WEIGHTS;
}

/** Recalcula el lead score de toda la tabla (o solo de un run) con los pesos guardados en Ajustes. */
export async function recomputeScores(sql: Sql, opts: { runId?: number; weights?: ScoreWeights } = {}): Promise<number> {
  const weights = opts.weights ?? (await getScoreWeights(sql));
  const expr = buildScoreSql(weights); // solo contiene números validados
  const res = opts.runId
    ? await sql.unsafe(`UPDATE leads SET score = ${expr} WHERE import_run_id = $1 AND score IS DISTINCT FROM ${expr}`, [opts.runId])
    : await sql.unsafe(`UPDATE leads SET score = ${expr} WHERE score IS DISTINCT FROM ${expr}`);
  return res.count;
}

// ------------------------------------------------------------------------------------------
// Agregados precalculados por país (tabla lead_stats)
// ------------------------------------------------------------------------------------------

export interface StatOption {
  value: string;
  label: string;
  count: number;
}

export interface LeadStats {
  /** Solo en "Todos": un elemento por país. */
  pais?: (StatOption & { fallo: number; contactables: number })[];
  /** Por provincia/departamento; fallo y contactables alimentan el mapa del dashboard. */
  provincia: (StatOption & { fallo: number; contactables: number })[];
  macro_categoria: StatOption[];
  categoria_valor: (StatOption & { macro: string })[];
  tipo_lead: StatOption[];
  idioma_web: StatOption[];
  problemas: StatOption[];
  rastreadores: StatOption[];
  ciudad: (StatOption & { provincia: string })[];
  base: { total: number; con_email: number; con_telefono: number; fallo: number };
}

/** Lista JSON ordenada a partir de una subconsulta (una sola ida y vuelta para todo). */
const agg = (sql: Sql, q: postgres.PendingQuery<postgres.Row[]>, order = "count DESC, value") =>
  sql`(SELECT coalesce(json_agg(t ORDER BY ${sql.unsafe(order)}), '[]'::json) FROM (${q}) t)`;

/** Recorre los leads de un país y calcula todos los agregados que solo cambian al importar. */
export async function computeLeadStats(sql: Sql, pais: string): Promise<LeadStats> {
  const [row] = await sql<{ data: LeadStats }[]>`
    SELECT json_build_object(
      'provincia', ${agg(sql, sql`
        SELECT provincia AS value, min(region) AS label, count(*)::int AS count,
               count(*) FILTER (WHERE tipo_lead = 'fallo_privacidad')::int AS fallo,
               count(*) FILTER (WHERE has_email OR has_phone)::int AS contactables
        FROM leads WHERE pais = ${pais} GROUP BY 1`)},
      'macro_categoria', ${agg(sql, sql`
        SELECT macro_categoria AS value, macro_categoria AS label, count(*)::int AS count FROM leads WHERE pais = ${pais} GROUP BY 1`)},
      'categoria_valor', ${agg(sql, sql`
        SELECT categoria_valor AS value, min(categoria_label) AS label, min(macro_categoria) AS macro, count(*)::int AS count
        FROM leads WHERE pais = ${pais} AND categoria_valor IS NOT NULL GROUP BY 1 HAVING count(*) >= 3`)},
      'tipo_lead', ${agg(sql, sql`
        SELECT tipo_lead::text AS value, tipo_lead::text AS label, count(*)::int AS count FROM leads WHERE pais = ${pais} GROUP BY 1`)},
      'idioma_web', ${agg(sql, sql`
        SELECT coalesce(idioma_web, '__none__') AS value, coalesce(idioma_web, '__none__') AS label, count(*)::int AS count
        FROM leads WHERE pais = ${pais} GROUP BY 1`)},
      'problemas', ${agg(sql, sql`
        SELECT p AS value, p AS label, count(*)::int AS count FROM leads, unnest(problemas) p WHERE pais = ${pais} GROUP BY 1`)},
      'rastreadores', ${agg(sql, sql`
        SELECT r AS value, r AS label, count(*)::int AS count FROM leads, unnest(rastreadores) r WHERE pais = ${pais} GROUP BY 1`)},
      'ciudad', ${agg(sql, sql`
        SELECT ciudad AS value, ciudad AS label, min(provincia) AS provincia, count(*)::int AS count
        FROM leads WHERE pais = ${pais} AND ciudad IS NOT NULL GROUP BY 1 HAVING count(*) >= 5 ORDER BY 4 DESC LIMIT 1500`)},
      'base', (
        SELECT json_build_object(
          'total', count(*)::int,
          'con_email', count(*) FILTER (WHERE has_email)::int,
          'con_telefono', count(*) FILTER (WHERE has_phone)::int,
          'fallo', count(*) FILTER (WHERE tipo_lead = 'fallo_privacidad')::int)
        FROM leads WHERE pais = ${pais})
    ) AS data`;
  const data = row!.data;
  await sql`
    INSERT INTO lead_stats (pais, data, computed_at) VALUES (${pais}, ${JSON.stringify(data)}::text::jsonb, now())
    ON CONFLICT (pais) DO UPDATE SET data = EXCLUDED.data, computed_at = EXCLUDED.computed_at`;
  return data;
}

/**
 * Agregados guardados; solo se calculan aquí si aún no existen para el país.
 * No se comprueban contra un count(*) vivo: con la tabla fuera de caché ese recuento tardaba
 * varios segundos y frenaba cada cambio de país. Quien modifica leads los mantiene al día:
 * la importación y db:refresh los recalculan, y el alta manual lo hace en segundo plano.
 */
export async function freshStats(sql: Sql, pais: string, stored: LeadStats | null): Promise<LeadStats> {
  return stored ?? computeLeadStats(sql, pais);
}

/** Une los agregados de varios países. Las regiones no se mezclan (sus códigos chocan): se resumen por país. */
export function mergeStats(byPais: Record<string, LeadStats>): LeadStats {
  const entries = Object.entries(byPais).filter(([, s]) => s.base.total > 0);
  const merge = <T extends StatOption>(pick: (s: LeadStats) => T[]): T[] => {
    const out = new Map<string, T>();
    for (const [, s] of entries)
      for (const o of pick(s)) {
        const prev = out.get(o.value);
        out.set(o.value, prev ? { ...prev, count: prev.count + o.count } : { ...o });
      }
    return [...out.values()].sort((a, b) => b.count - a.count);
  };
  const sum = (k: keyof LeadStats["base"]) => entries.reduce((n, [, s]) => n + s.base[k], 0);
  return {
    pais: entries
      .map(([value, s]) => ({
        value,
        label: isPais(value) ? COUNTRY_META[value].name : value,
        count: s.base.total,
        fallo: s.base.fallo,
        contactables: s.provincia.reduce((n, p) => n + p.contactables, 0),
      }))
      .sort((a, b) => b.count - a.count),
    provincia: [],
    macro_categoria: merge((s) => s.macro_categoria),
    categoria_valor: merge((s) => s.categoria_valor),
    tipo_lead: merge((s) => s.tipo_lead),
    idioma_web: merge((s) => s.idioma_web),
    problemas: merge((s) => s.problemas),
    rastreadores: merge((s) => s.rastreadores),
    ciudad: merge((s) => s.ciudad),
    base: { total: sum("total"), con_email: sum("con_email"), con_telefono: sum("con_telefono"), fallo: sum("fallo") },
  };
}

/** Agregados del ámbito a partir de las filas de lead_stats ({ CA: {…}, CO: {…} }). */
export async function scopeStats(sql: Sql, scope: Scope, stored: Record<string, LeadStats> | null): Promise<LeadStats> {
  return scope === ALL ? mergeStats(stored ?? {}) : freshStats(sql, scope, stored?.[scope] ?? null);
}

/** Recalcula los agregados de todos los países con leads o con agregados guardados (al final de cada importación). */
export async function refreshLeadStats(sql: Sql): Promise<void> {
  const rows = await sql<{ pais: string }[]>`SELECT pais FROM leads UNION SELECT pais FROM lead_stats`;
  for (const { pais } of rows) await computeLeadStats(sql, pais);
}
