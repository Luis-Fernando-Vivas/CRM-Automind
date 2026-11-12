import "server-only";
import type { Pais } from "@/lib/country";
import type { LeadsQuery, Selection, SortableColumn } from "@/lib/leads/filters";
import { sql } from "@/server/db/client";
import { buildWhere } from "./where";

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
  l.id, l.nombre, l.provincia, l.region, l.ciudad, l.ciudad_origen, l.categoria_label, l.categoria_valor, l.macro_categoria,
  l.tipo_lead, l.score, l.email, l.telefono_e164, l.web, l.facebook_url, l.instagram_url, l.n_legales, l.problemas,
  l.rastreadores, l.rastreadores_sin_aviso, l.tiempo_carga, l.idioma_web, l.stage_id, l.assigned_to,
  l.last_contact_at, l.next_follow_up_at, l.do_not_contact, l.duplicate_group_id, l.duplicate_status,
  coalesce((SELECT array_agg(lt.tag_id) FROM lead_tags lt WHERE lt.lead_id = l.id), '{}') AS tag_ids`;

export async function listLeads(q: LeadsQuery, pais: Pais) {
  const where = buildWhere(sql, pais, q.filter, q.q);
  const needsJoin = q.sort.some((s) => s.id === "stage" || s.id === "assigned");
  const order = sql.unsafe(
    [...q.sort.map((s) => `${SORT_SQL[s.id]} ${s.desc ? "DESC" : "ASC"} NULLS LAST`), "l.id ASC"].join(", "),
  );
  const joins = needsJoin
    ? sql`LEFT JOIN pipeline_stages s ON s.id = l.stage_id LEFT JOIN users u ON u.id = l.assigned_to`
    : sql``;

  const started = performance.now();
  const [rows, [count]] = await Promise.all([
    sql<LeadListRow[]>`SELECT ${LIST_COLUMNS} FROM leads l ${joins} ${where} ORDER BY ${order} LIMIT ${q.limit} OFFSET ${q.offset}`,
    q.offset === 0 ? sql<{ n: number }[]>`SELECT count(*)::int AS n FROM leads l ${where}` : Promise.resolve([{ n: -1 }]),
  ]);
  return { rows, total: count?.n ?? 0, ms: Math.round(performance.now() - started) };
}

/** Ids que corresponden a una selección (lista explícita o "todos los que cumplen el filtro"). */
export async function resolveSelection(sel: Selection, pais: Pais, max = 200_000): Promise<number[]> {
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

const facetsCache = new Map<Pais, { at: number; data: Promise<FacetsData> }>();
const FACETS_TTL_MS = 60_000;

/**
 * Opciones de los filtros con conteos globales. Son 11 agregados sobre toda la tabla y
 * cambian poco, así que se cachean 60 s por instancia (además de la caché del cliente).
 */
export function getFacets(pais: Pais): Promise<FacetsData> {
  const hit = facetsCache.get(pais);
  if (hit && Date.now() - hit.at < FACETS_TTL_MS) return hit.data;
  const data = loadFacets(pais);
  facetsCache.set(pais, { at: Date.now(), data });
  data.catch(() => { if (facetsCache.get(pais)?.data === data) facetsCache.delete(pais); });
  return data;
}

async function loadFacets(pais: Pais) {
  const [provincias, macros, categorias, tipos, idiomas, problemas, rastreadores, stages, users, tags, ciudades] = await Promise.all([
    sql<FacetOption[]>`SELECT provincia AS value, min(region) AS label, count(*)::int AS count FROM leads WHERE pais = ${pais} GROUP BY 1 ORDER BY 3 DESC`,
    sql<FacetOption[]>`SELECT macro_categoria AS value, macro_categoria AS label, count(*)::int AS count FROM leads WHERE pais = ${pais} GROUP BY 1 ORDER BY 3 DESC`,
    sql<(FacetOption & { macro: string })[]>`
      SELECT categoria_valor AS value, min(categoria_label) AS label, min(macro_categoria) AS macro, count(*)::int AS count
      FROM leads WHERE pais = ${pais} AND categoria_valor IS NOT NULL GROUP BY 1 HAVING count(*) >= 3 ORDER BY 4 DESC`,
    sql<FacetOption[]>`SELECT tipo_lead::text AS value, tipo_lead::text AS label, count(*)::int AS count FROM leads WHERE pais = ${pais} GROUP BY 1 ORDER BY 3 DESC`,
    sql<FacetOption[]>`SELECT coalesce(idioma_web, '__none__') AS value, coalesce(idioma_web, '__none__') AS label, count(*)::int AS count FROM leads WHERE pais = ${pais} GROUP BY 1 ORDER BY 3 DESC`,
    sql<FacetOption[]>`SELECT p AS value, p AS label, count(*)::int AS count FROM leads, unnest(problemas) p WHERE pais = ${pais} GROUP BY 1 ORDER BY 3 DESC`,
    sql<FacetOption[]>`SELECT r AS value, r AS label, count(*)::int AS count FROM leads, unnest(rastreadores) r WHERE pais = ${pais} GROUP BY 1 ORDER BY 3 DESC`,
    sql<(FacetOption & { kind: string })[]>`
      SELECT s.id::text AS value, s.name AS label, s.color, s.kind, (SELECT count(*)::int FROM leads l WHERE l.stage_id = s.id AND l.pais = ${pais}) AS count
      FROM pipeline_stages s ORDER BY s.position`,
    sql<(FacetOption & { color: string; role: string })[]>`
      SELECT u.id::text AS value, u.name AS label, u.avatar_color AS color, u.role::text AS role,
             (SELECT count(*)::int FROM leads l WHERE l.assigned_to = u.id AND l.pais = ${pais}) AS count
      FROM users u WHERE u.active ORDER BY u.name`,
    sql<FacetOption[]>`
      SELECT t.id::text AS value, t.name AS label, t.color, (SELECT count(*)::int FROM lead_tags lt JOIN leads l ON l.id = lt.lead_id AND l.pais = ${pais} WHERE lt.tag_id = t.id) AS count
      FROM tags t ORDER BY t.name`,
    sql<(FacetOption & { provincia: string })[]>`
      SELECT ciudad AS value, ciudad AS label, min(provincia) AS provincia, count(*)::int AS count
      FROM leads WHERE pais = ${pais} AND ciudad IS NOT NULL GROUP BY 1 HAVING count(*) >= 5 ORDER BY 4 DESC LIMIT 1500`,
  ]);
  const [noStage] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM leads WHERE pais = ${pais} AND stage_id IS NULL`;
  return {
    provincia: provincias, macro_categoria: macros, categoria_valor: categorias, tipo_lead: tipos, idioma_web: idiomas,
    problemas, rastreadores, stage_id: stages, assigned_to: users, tags, ciudad: ciudades, noStageCount: noStage?.n ?? 0,
  };
}
type FacetsData = Awaited<ReturnType<typeof loadFacets>>;
export type Facets = FacetsData;

export async function getLeadDetail(id: number) {
  const [lead] = await sql`
    SELECT l.*, s.name AS stage_name, s.color AS stage_color, s.kind AS stage_kind,
           u.name AS assigned_name, u.avatar_color AS assigned_color
    FROM leads l
    LEFT JOIN pipeline_stages s ON s.id = l.stage_id
    LEFT JOIN users u ON u.id = l.assigned_to
    WHERE l.id = ${id}`;
  if (!lead) return null;
  const [tags, activities, duplicates] = await Promise.all([
    sql`SELECT t.id, t.name, t.color FROM lead_tags lt JOIN tags t ON t.id = lt.tag_id WHERE lt.lead_id = ${id} ORDER BY t.name`,
    sql`
      SELECT a.id, a.type, a.outcome, a.body, a.mentions, a.meta, a.created_at,
             u.id AS user_id, u.name AS user_name, u.avatar_color AS user_color
      FROM activities a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.lead_id = ${id} ORDER BY a.created_at DESC LIMIT 200`,
    sql`
      SELECT l2.id, l2.nombre, l2.ciudad, l2.provincia, l2.email, l2.telefono_e164, g.reason, g.status, g.id AS group_id
      FROM lead_duplicates ld
      JOIN duplicate_groups g ON g.id = ld.group_id
      JOIN lead_duplicates ld2 ON ld2.group_id = g.id AND ld2.lead_id <> ${id}
      JOIN leads l2 ON l2.id = ld2.lead_id
      WHERE ld.lead_id = ${id}
      ORDER BY g.id, l2.id`,
  ]);
  return { lead, tags, activities, duplicates };
}
