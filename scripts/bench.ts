/**
 * Verificación + benchmark sobre la base importada.
 *   npm run bench
 *  1. Paridad del lead score: SQL (recalculo masivo) vs TypeScript (computeLeadScore) en todas las filas.
 *  2. Pureza de la inferencia de ciudad (cuán dominante es la ciudad modal por FSA / celda).
 *  3. Latencia de consultas típicas del explorador de Leads (objetivo < 300 ms).
 */
import "dotenv/config";
import postgres from "postgres";
import { computeLeadScore, type LeadType } from "../src/lib/scoring";
import { getScoreWeights } from "../src/server/import/postprocess";

const sql = postgres((process.env.DIRECT_URL || process.env.DATABASE_URL)!, { max: 4, onnotice: () => {} });

async function scoreParity() {
  const weights = await getScoreWeights(sql);
  let total = 0;
  let mismatches = 0;
  const examples: unknown[] = [];
  await sql`
    SELECT id, score, n_legales, cardinality(problemas) AS pc, cardinality(rastreadores_sin_aviso) AS tc,
           tiempo_carga, has_email, has_phone, tipo_lead, (has_facebook OR has_instagram) AS has_social, (direccion IS NOT NULL) AS has_address, macro_categoria
    FROM leads`.cursor(5000, (rows) => {
    for (const r of rows) {
      total++;
      const ts = computeLeadScore(
        {
          nLegales: r.n_legales, problemCount: Number(r.pc), trackersWithoutNoticeCount: Number(r.tc),
          loadTimeSec: r.tiempo_carga, hasEmail: r.has_email, hasPhone: r.has_phone, leadType: r.tipo_lead as LeadType,
          hasSocial: r.has_social, hasAddress: r.has_address, macro: r.macro_categoria,
        },
        weights,
      );
      if (ts !== r.score) {
        mismatches++;
        if (examples.length < 5) examples.push({ id: r.id, sql: r.score, ts });
      }
    }
  });
  console.log(`\n1) Paridad lead score SQL vs TS: ${total - mismatches}/${total} idénticos${mismatches ? ` — ${mismatches} difieren` : " ✅"}`);
  if (examples.length) console.log(examples);
}

async function cityPurity() {
  const [fsa] = await sql<{ purity: number; fsas: number }[]>`
    WITH s AS (
      SELECT fsa, ciudad, count(*) n, sum(count(*)) OVER (PARTITION BY fsa) t,
             row_number() OVER (PARTITION BY fsa ORDER BY count(*) DESC) rk
      FROM leads WHERE ciudad_origen = 'original' AND fsa IS NOT NULL AND substr(fsa, 2, 1) <> '0' GROUP BY fsa, ciudad)
    SELECT round(100.0 * sum(n) FILTER (WHERE rk = 1) / sum(n), 1)::float AS purity, count(DISTINCT fsa)::int AS fsas FROM s`;
  const [geo] = await sql<{ purity: number }[]>`
    WITH s AS (
      SELECT floor(lat / 0.05) cy, floor(lon / 0.05) cx, ciudad, count(*) n,
             row_number() OVER (PARTITION BY floor(lat / 0.05), floor(lon / 0.05) ORDER BY count(*) DESC) rk
      FROM leads WHERE ciudad_origen = 'original' AND lat IS NOT NULL GROUP BY 1, 2, 3)
    SELECT round(100.0 * sum(n) FILTER (WHERE rk = 1) / sum(n), 1)::float AS purity FROM s`;
  const bySource = await sql`SELECT coalesce(ciudad_origen::text, 'sin ciudad') AS origen, count(*)::int AS n FROM leads GROUP BY 1 ORDER BY 2 DESC`;
  console.log(`\n2) Inferencia de ciudad — pureza de la ciudad modal: FSA urbano ${fsa?.purity}% (${fsa?.fsas} FSA) · celda 5 km ${geo?.purity}%`);
  console.table(bySource);
}

async function time<T>(label: string, fn: () => Promise<T>, runs = 5) {
  await fn(); // calentamiento
  const t: number[] = [];
  let rows = 0;
  for (let i = 0; i < runs; i++) {
    const s = performance.now();
    const r = (await fn()) as unknown as unknown[];
    t.push(performance.now() - s);
    rows = Array.isArray(r) ? r.length : 0;
  }
  t.sort((a, b) => a - b);
  const p50 = t[Math.floor(t.length / 2)]!;
  const max = t[t.length - 1]!;
  return { consulta: label, filas: rows, "p50 ms": +p50.toFixed(1), "max ms": +max.toFixed(1), ok: max < 300 ? "✅" : "❌" };
}

const COLS = sql`id, nombre, ciudad, provincia, categoria_label, tipo_lead, score, email, telefono_e164, n_legales, stage_id`;

async function bench() {
  const results = [
    await time("Página 1 sin filtros, orden score", () => sql`SELECT ${COLS} FROM leads ORDER BY score DESC, id LIMIT 50`),
    await time("COUNT total con filtros ON + Salud", () => sql`SELECT count(*) FROM leads WHERE provincia = 'ON' AND macro_categoria = 'Salud'`),
    await time("Filtro ON + Salud + tiene teléfono, página", () =>
      sql`SELECT ${COLS}, count(*) OVER() AS total FROM leads WHERE provincia = 'ON' AND macro_categoria = 'Salud' AND has_phone ORDER BY score DESC, id LIMIT 50`),
    await time("Búsqueda 'dental' (trigram) + total", () =>
      sql`SELECT ${COLS}, count(*) OVER() AS total FROM leads WHERE search_text LIKE ${"%dental%"} ORDER BY score DESC, id LIMIT 50`),
    await time("Búsqueda 'montreal' sin acentos", () =>
      sql`SELECT ${COLS}, count(*) OVER() AS total FROM leads WHERE search_text LIKE ${"%montreal%"} ORDER BY score DESC, id LIMIT 50`),
    await time("Búsqueda 2 términos 'pizza toronto'", () =>
      sql`SELECT ${COLS}, count(*) OVER() AS total FROM leads WHERE search_text LIKE ${"%pizza%"} AND search_text LIKE ${"%toronto%"} ORDER BY score DESC, id LIMIT 50`),
    await time("Meta Pixel sin aviso de cookies (arrays GIN)", () =>
      sql`SELECT ${COLS}, count(*) OVER() AS total FROM leads WHERE problemas @> ${["rastreadores_sin_aviso"]} AND rastreadores_sin_aviso && ${["Meta Pixel"]} ORDER BY score DESC, id LIMIT 50`),
    await time("Vista guardada: dentistas ON/BC con Meta Pixel", () =>
      sql`SELECT ${COLS}, count(*) OVER() AS total FROM leads WHERE provincia IN ('ON','BC') AND categoria_valor = 'dentist' AND rastreadores && ${["Meta Pixel"]} ORDER BY score DESC, id LIMIT 50`),
    await time("OR combinado (email OR teléfono) AND n_legales 1–3", () =>
      sql`SELECT ${COLS}, count(*) OVER() AS total FROM leads WHERE (has_email OR has_phone) AND n_legales BETWEEN 1 AND 3 ORDER BY score DESC, id LIMIT 50`),
    await time("Facetas por provincia (filtro tipo)", () =>
      sql`SELECT provincia, count(*) FROM leads WHERE tipo_lead = 'fallo_privacidad' GROUP BY provincia`),
    await time("Facetas por macro-categoría (sin filtro)", () => sql`SELECT macro_categoria, count(*) FROM leads GROUP BY 1`),
    await time("Página profunda (offset 100.000)", () => sql`SELECT ${COLS} FROM leads ORDER BY score DESC, id LIMIT 50 OFFSET 100000`),
    await time("Mapa: puntos en bbox Vancouver", () =>
      sql`SELECT id, lat, lon, score FROM leads WHERE lat BETWEEN 49.2 AND 49.35 AND lon BETWEEN -123.25 AND -123.0 LIMIT 5000`),
  ];
  console.log("\n3) Latencia de consultas (5 ejecuciones tras calentamiento, medido desde Node):");
  console.table(results);
}

async function main() {
  const [{ n } = { n: 0 }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM leads`;
  console.log(`Leads en BD: ${n.toLocaleString("es-ES")}`);
  await scoreParity();
  await cityPurity();
  await bench();
  await sql.end();
}

main().catch(async (e) => {
  console.error(e);
  await sql.end();
  process.exit(1);
});
