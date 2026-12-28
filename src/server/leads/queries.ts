import "server-only";
import { ALL, type Pais, type Scope } from "@/lib/country";
import { countActiveConditions, type LeadsQuery, type Selection, type SortableColumn } from "@/lib/leads/filters";
import { type LeadStats, scopeStats } from "@/server/import/postprocess";
import { sql } from "@/server/db/client";
import { buildWhere, inScope } from "./where";

const SORT_SQL: Record<SortableColumn, string> = {
  nombre: "l.nombre",
  score: "l.score",
  provincia: "l.provincia",
  ciudad: "l.ciudad",
  categoria_label: "l.categoria_label",
  macro_categoria: "l.macro_categoria",
  tipo_lead: "l.tipo_lead",
  n_legales: "coalesce(l.n_legales, 0)",
  tiempo_carga: "l.tiempo_carga",
  last_contact_at: "l.last_contact_at",
  next_follow_up_at: "l.next_follow_up_at",
  created_at: "l.created_at",
  stage: "s.position",
  assigned: "u.name",
};

export interface LeadListRow {
  id: number;
  nombre: string;
  pais: Pais;
  provincia: string;
  region: string;
  ciudad: string | null;
  ciudad_origen: string | null;
  categoria_label: string;
  categoria_valor: string | null;
  macro_categoria: string;
  tipo_lead: string;
  score: number;
  email: string | null;
  telefono_e164: string | null;
  web: string | null;
  facebook_url: string | null;
  instagram_url: string | null;
  n_legales: number | null;
  problemas: string[];
  rastreadores: string[];
  rastreadores_sin_aviso: string[];
  tiempo_carga: number | null;
  idioma_web: string | null;
  stage_id: number | null;
  assigned_to: number | null;
  last_contact_at: string | null;
  next_follow_up_at: string | null;
  do_not_contact: boolean;
  duplicate_group_id: number | null;
  duplicate_status: string | null;
  tag_ids: number[];
}

const LIST_COLUMNS = sql`
  l.id, l.nombre, l.pais, l.provincia, l.region, l.ciudad, l.ciudad_origen, l.categoria_label, l.categoria_valor, l.macro_categoria,
  l.tipo_lead, l.score, l.email, l.telefono_e164, l.web, l.facebook_url, l.instagram_url, l.n_legales, l.problemas,
  l.rastreadores, l.rastreadores_sin_aviso, l.tiempo_carga, l.idioma_web, l.stage_id, l.assigned_to,
  l.last_contact_at, l.next_follow_up_at, l.do_not_contact, l.duplicate_group_id, l.duplicate_status,
  coalesce((SELECT array_agg(lt.tag_id) FROM lead_tags lt WHERE lt.lead_id = l.id), '{}') AS tag_ids`;

export async function listLeads(q: LeadsQuery, pais: Scope) {
  const where = buildWhere(sql, pais, q.filter, q.q);
  const needsJoin = q.sort.some((s) => s.id === "stage" || s.id === "assigned");
  const order = sql.unsafe(
    // En "Todos" el orden por score sale de leads_score_idx (score DESC, id); score nunca es nulo
    [...q.sort.map((s) => `${SORT_SQL[s.id]} ${s.desc ? "DESC" : "ASC"}${pais === ALL && s.id === "score" ? "" : " NULLS LAST"}`), "l.id ASC"].join(", "),
  );
  const joins = needsJoin
    ? sql`LEFT JOIN pipeline_stages s ON s.id = l.stage_id LEFT JOIN users u ON u.id = l.assigned_to`
    : sql``;

  // Sin filtros ni búsqueda el total es el del país, ya precalculado en lead_stats: un count(*)
  // sobre ~140.000 filas tarda segundos cuando la tabla no está en la caché de Postgres.
  const unfiltered = !q.q.trim() && countActiveConditions(q.filter) === 0;
  const started = performance.now();
  const [rows, [count]] = await Promise.all([
    sql<LeadListRow[]>`SELECT ${LIST_COLUMNS} FROM leads l ${joins} ${where} ORDER BY ${order} LIMIT ${q.limit} OFFSET ${q.offset}`,
    q.offset !== 0
      ? Promise.resolve([{ n: -1 }])
      : unfiltered
        ? sql<{ n: number }[]>`
            SELECT coalesce((SELECT sum((l.data->'base'->>'total')::int)::int FROM lead_stats l WHERE ${inScope(sql, pais)}),
                            (SELECT count(*)::int FROM leads l WHERE ${inScope(sql, pais)})) AS n`
        : sql<{ n: number }[]>`SELECT count(*)::int AS n FROM leads l ${where}`,
  ]);
  return { rows, total: count?.n ?? 0, ms: Math.round(performance.now() - started) };
}

/** Ids que corresponden a una selección (lista explícita o "todos los que cumplen el filtro"). */
export async function resolveSelection(sel: Selection, pais: Scope, max = 200_000): Promise<number[]> {
  if (sel.mode === "ids") return sel.ids.slice(0, max);
  const where = buildWhere(sql, pais, sel.filter, sel.q);
  const rows = await sql<{ id: number }[]>`SELECT l.id FROM leads l ${where} ORDER BY l.id LIMIT ${max}`;
  const excluded = new Set(sel.excludeIds);
  return rows.map((r) => r.id).filter((id) => !excluded.has(id));
}

export interface FacetOption {
  value: string;
  label: string;
  count: number;
  color?: string;
}

const facetsCache = new Map<Scope, { at: number; data: Promise<FacetsData> }>();
const FACETS_TTL_MS = 60_000;

/**
 * Opciones de los filtros con conteos globales. Son 11 agregados sobre toda la tabla y
 * cambian poco, así que se cachean 60 s por instancia (además de la caché del cliente).
 */
export function getFacets(pais: Scope): Promise<FacetsData> {
  const hit = facetsCache.get(pais);
  if (hit && Date.now() - hit.at < FACETS_TTL_MS) return hit.data;
  const data = loadFacets(pais);
  facetsCache.set(pais, { at: Date.now(), data });
  data.catch(() => { if (facetsCache.get(pais)?.data === data) facetsCache.delete(pais); });
  return data;
}

/** Lista JSON ordenada a partir de una subconsulta. */
const jsonList = (q: ReturnType<typeof sql>, order: string) =>
  sql`(SELECT coalesce(json_agg(t ORDER BY ${sql.unsafe(order)}), '[]'::json) FROM (${q}) t)`;

/**
 * Una sola consulta: los agregados que solo cambian al importar salen de lead_stats y los
 * recuentos del CRM (etapas, vendedores, etiquetas, en pipeline) se calculan en vivo con índices.
 */
async function loadFacets(pais: Scope) {
  const [row] = await sql<
    {
      stats: Record<string, LeadStats> | null;
      stages: (FacetOption & { kind: string; color: string })[];
      users: (FacetOption & { color: string; role: string })[];
      tags: (FacetOption & { color: string })[];
      in_pipeline: number;
    }[]
  >`
    SELECT
      (SELECT json_object_agg(l.pais, l.data) FROM lead_stats l WHERE ${inScope(sql, pais)}) AS stats,
      ${jsonList(sql`
        SELECT s.id::text AS value, s.name AS label, s.color, s.kind, s.position,
               (SELECT count(*)::int FROM leads l WHERE l.stage_id = s.id AND ${inScope(sql, pais)}) AS count
        FROM pipeline_stages s`, "position, value")} AS stages,
      ${jsonList(sql`
        SELECT u.id::text AS value, u.name AS label, u.avatar_color AS color, u.role::text AS role,
               (SELECT count(*)::int FROM leads l WHERE l.assigned_to = u.id AND ${inScope(sql, pais)}) AS count
        FROM users u WHERE u.active`, "label")} AS users,
      ${jsonList(sql`
        SELECT t.id::text AS value, t.name AS label, t.color,
               (SELECT count(*)::int FROM lead_tags lt JOIN leads l ON l.id = lt.lead_id AND ${inScope(sql, pais)} WHERE lt.tag_id = t.id) AS count
        FROM tags t`, "label")} AS tags,
      (SELECT count(*)::int FROM leads l WHERE ${inScope(sql, pais)} AND l.stage_id IS NOT NULL) AS in_pipeline`;
  const stats = await scopeStats(sql, pais, row!.stats);
  return {
    pais: stats.pais ?? [],
    provincia: stats.provincia,
    macro_categoria: stats.macro_categoria,
    categoria_valor: stats.categoria_valor,
    tipo_lead: stats.tipo_lead,
    idioma_web: stats.idioma_web,
    problemas: stats.problemas,
    rastreadores: stats.rastreadores,
    stage_id: row!.stages,
    assigned_to: row!.users,
    tags: row!.tags,
    ciudad: stats.ciudad,
    noStageCount: stats.base.total - row!.in_pipeline,
  };
}
type FacetsData = Awaited<ReturnType<typeof loadFacets>>;
export type Facets = FacetsData;

/** Ficha completa en una sola consulta (lead + etiquetas + actividad + duplicados). */
export async function getLeadDetail(id: number) {
  const [row] = await sql`
    SELECT l.*, s.name AS stage_name, s.color AS stage_color, s.kind AS stage_kind,
           u.name AS assigned_name, u.avatar_color AS assigned_color,
           ${jsonList(sql`SELECT t.id, t.name, t.color FROM lead_tags lt JOIN tags t ON t.id = lt.tag_id WHERE lt.lead_id = ${id}`, "name")} AS _tags,
           ${jsonList(sql`
             SELECT a.id, a.type, a.outcome, a.body, a.mentions, a.meta, a.created_at,
                    au.id AS user_id, au.name AS user_name, au.avatar_color AS user_color
             FROM activities a LEFT JOIN users au ON au.id = a.user_id
             WHERE a.lead_id = ${id} ORDER BY a.created_at DESC LIMIT 200`, "created_at DESC")} AS _activities,
           ${jsonList(sql`
             SELECT l2.id, l2.nombre, l2.ciudad, l2.provincia, l2.email, l2.telefono_e164, g.reason, g.status, g.id AS group_id
             FROM lead_duplicates ld
             JOIN duplicate_groups g ON g.id = ld.group_id
             JOIN lead_duplicates ld2 ON ld2.group_id = g.id AND ld2.lead_id <> ${id}
             JOIN leads l2 ON l2.id = ld2.lead_id
             WHERE ld.lead_id = ${id}`, "group_id, id")} AS _duplicates
    FROM leads l
    LEFT JOIN pipeline_stages s ON s.id = l.stage_id
    LEFT JOIN users u ON u.id = l.assigned_to
    WHERE l.id = ${id}`;
  if (!row) return null;
  const { _tags: tags, _activities: activities, _duplicates: duplicates, ...lead } = row;
  return { lead, tags, activities, duplicates };
}

export interface UsedCountry {
  pais: Pais;
  /** Total precalculado; null si aún no se ha calculado para el país. */
  count: number | null;
}

/**
 * Países con al menos un lead. Salta de un país al siguiente por el índice (pais, …) en vez de
 * recorrer la tabla, así que un país nuevo aparece en cuanto se crea su primer lead.
 */
export async function getUsedCountries(): Promise<UsedCountry[]> {
  return sql<UsedCountry[]>`
    WITH RECURSIVE used AS (
      SELECT min(pais::text) AS pais FROM (SELECT pais FROM leads ORDER BY pais LIMIT 1) f
      UNION ALL
      SELECT (SELECT l.pais::text FROM leads l WHERE l.pais > u.pais::char(2) ORDER BY l.pais LIMIT 1) FROM used u WHERE u.pais IS NOT NULL
    )
    SELECT u.pais, nullif((s.data->'base'->>'total')::int, 0) AS count
    FROM used u LEFT JOIN lead_stats s ON s.pais = u.pais::char(2)
    WHERE u.pais IS NOT NULL`;
}
