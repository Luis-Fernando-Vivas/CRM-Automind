/**
 * Traduce el modelo de filtros (validado con Zod) a un fragmento SQL parametrizado.
 * Todos los nombres de columna salen de una lista blanca; los valores siempre van como parámetros.
 */
import type postgres from "postgres";
import { ALL, type Scope } from "@/lib/country";
import { type Condition, type FilterGroup, isConditionComplete, isGroup, type LeadFilter, NONE } from "@/lib/leads/filters";

type Sql = postgres.Sql;
type Frag = postgres.PendingQuery<postgres.Row[]> | postgres.Fragment;

const COLUMN: Record<string, string> = {
  pais: "l.pais",
  provincia: "l.provincia",
  ciudad: "l.ciudad",
  macro_categoria: "l.macro_categoria",
  categoria_valor: "l.categoria_valor",
  tipo_lead: "l.tipo_lead::text",
  idioma_web: "l.idioma_web",
  stage_id: "l.stage_id",
  assigned_to: "l.assigned_to",
  ciudad_origen: "l.ciudad_origen::text",
  has_email: "l.has_email",
  has_phone: "l.has_phone",
  has_web: "l.has_web",
  has_facebook: "l.has_facebook",
  has_instagram: "l.has_instagram",
  do_not_contact: "l.do_not_contact",
  n_legales: "l.n_legales",
  score: "l.score",
  tiempo_carga: "l.tiempo_carga",
  problemas: "l.problemas",
  rastreadores: "l.rastreadores",
  rastreadores_sin_aviso: "l.rastreadores_sin_aviso",
  last_contact_at: "l.last_contact_at",
};

const INT_FIELDS = new Set(["stage_id", "assigned_to"]);

const asArray = (v: Condition["value"]): (string | number)[] =>
  v == null ? [] : Array.isArray(v) ? (v.filter((x) => x != null) as (string | number)[]) : [v];

function enumCondition(sql: Sql, c: Condition): Frag | null {
  const col = sql.unsafe(COLUMN[c.field]!);
  if (c.op === "is_empty") return sql`${col} IS NULL`;
  if (c.op === "not_empty") return sql`${col} IS NOT NULL`;
  const values = asArray(c.value).map(String);
  const includeNone = values.includes(NONE);
  const real = values.filter((v) => v !== NONE);
  const typed = INT_FIELDS.has(c.field) ? real.map(Number).filter(Number.isFinite) : real;
  if (c.op === "in") {
    const parts: Frag[] = [];
    if (typed.length) parts.push(INT_FIELDS.has(c.field) ? sql`${col} = ANY(${typed as number[]}::int[])` : sql`${col} = ANY(${typed as string[]}::text[])`);
    if (includeNone) parts.push(sql`${col} IS NULL`);
    return parts.length ? join(sql, parts, "OR") : null;
  }
  if (c.op === "not_in") {
    const parts: Frag[] = [];
    if (typed.length)
      parts.push(
        INT_FIELDS.has(c.field)
          ? sql`(${col} IS NULL OR NOT (${col} = ANY(${typed as number[]}::int[])))`
          : sql`(${col} IS NULL OR NOT (${col} = ANY(${typed as string[]}::text[])))`,
      );
    if (includeNone) parts.push(sql`${col} IS NOT NULL`);
    return parts.length ? join(sql, parts, "AND") : null;
  }
  return null;
}

function rangeCondition(sql: Sql, c: Condition): Frag | null {
  const col = sql.unsafe(COLUMN[c.field]!);
  if (c.op === "is_empty") return sql`${col} IS NULL`;
  if (c.op === "not_empty") return sql`${col} IS NOT NULL`;
  const [a, b] = Array.isArray(c.value) ? c.value : [c.value, c.value];
  const lo = a == null || a === "" ? null : Number(a);
  const hi = b == null || b === "" ? null : Number(b);
  // n_legales vacío equivale a 0 (sin análisis)
  const expr = c.field === "n_legales" ? sql`coalesce(${col}, 0)` : col;
  if (c.op === "gte" && lo != null) return sql`${expr} >= ${lo}`;
  if (c.op === "lte" && lo != null) return sql`${expr} <= ${lo}`;
  if (c.op === "between") {
    if (lo != null && hi != null) return sql`${expr} BETWEEN ${lo} AND ${hi}`;
    if (lo != null) return sql`${expr} >= ${lo}`;
    if (hi != null) return sql`${expr} <= ${hi}`;
  }
  return null;
}

function arrayCondition(sql: Sql, c: Condition): Frag | null {
  if (c.field === "tags") {
    const ids = asArray(c.value).map(Number).filter(Number.isFinite);
    if (c.op === "is_empty") return sql`NOT EXISTS (SELECT 1 FROM lead_tags lt WHERE lt.lead_id = l.id)`;
    if (c.op === "not_empty") return sql`EXISTS (SELECT 1 FROM lead_tags lt WHERE lt.lead_id = l.id)`;
    if (!ids.length) return null;
    if (c.op === "any") return sql`EXISTS (SELECT 1 FROM lead_tags lt WHERE lt.lead_id = l.id AND lt.tag_id = ANY(${ids}::int[]))`;
    if (c.op === "none") return sql`NOT EXISTS (SELECT 1 FROM lead_tags lt WHERE lt.lead_id = l.id AND lt.tag_id = ANY(${ids}::int[]))`;
    if (c.op === "all")
      return sql`(SELECT count(DISTINCT lt.tag_id) FROM lead_tags lt WHERE lt.lead_id = l.id AND lt.tag_id = ANY(${ids}::int[])) = ${ids.length}`;
    return null;
  }
  const col = sql.unsafe(COLUMN[c.field]!);
  if (c.op === "is_empty") return sql`${col} = '{}'`;
  if (c.op === "not_empty") return sql`${col} <> '{}'`;
  const values = asArray(c.value).map(String);
  if (!values.length) return null;
  if (c.op === "any") return sql`${col} && ${values}::text[]`;
  if (c.op === "all") return sql`${col} @> ${values}::text[]`;
  if (c.op === "none") return sql`NOT (${col} && ${values}::text[])`;
  return null;
}

function dateCondition(sql: Sql, c: Condition): Frag | null {
  const col = sql.unsafe(COLUMN[c.field]!);
  if (c.op === "is_empty") return sql`${col} IS NULL`;
  if (c.op === "not_empty") return sql`${col} IS NOT NULL`;
  const v = Array.isArray(c.value) ? c.value[0] : c.value;
  if (v == null || v === "") return null;
  if (c.op === "within_days") return sql`${col} >= now() - make_interval(days => ${Number(v)})`;
  if (c.op === "older_than_days") return sql`${col} < now() - make_interval(days => ${Number(v)})`;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) return null;
  if (c.op === "after") return sql`${col} >= ${d}`;
  if (c.op === "before") return sql`${col} < ${d}`;
  return null;
}

function boolCondition(sql: Sql, c: Condition): Frag | null {
  const truthy = c.op === "is_true";
  if (c.op !== "is_true" && c.op !== "is_false") return null;
  if (c.field === "duplicate") {
    return truthy ? sql`l.duplicate_group_id IS NOT NULL AND l.duplicate_status = 'pendiente'` : sql`(l.duplicate_group_id IS NULL OR l.duplicate_status <> 'pendiente')`;
  }
  const col = sql.unsafe(COLUMN[c.field]!);
  return truthy ? sql`${col}` : sql`NOT ${col}`;
}

const KIND: Record<string, (sql: Sql, c: Condition) => Frag | null> = {
  pais: enumCondition, provincia: enumCondition, ciudad: enumCondition, macro_categoria: enumCondition, categoria_valor: enumCondition,
  tipo_lead: enumCondition, idioma_web: enumCondition, stage_id: enumCondition, assigned_to: enumCondition,
  ciudad_origen: enumCondition,
  has_email: boolCondition, has_phone: boolCondition, has_web: boolCondition, has_facebook: boolCondition,
  has_instagram: boolCondition, duplicate: boolCondition, do_not_contact: boolCondition,
  n_legales: rangeCondition, score: rangeCondition, tiempo_carga: rangeCondition,
  problemas: arrayCondition, rastreadores: arrayCondition, rastreadores_sin_aviso: arrayCondition, tags: arrayCondition,
  last_contact_at: dateCondition,
};

function join(sql: Sql, parts: Frag[], op: "AND" | "OR"): Frag {
  const sep = sql.unsafe(` ${op} `);
  return parts.slice(1).reduce<Frag>((acc, p) => sql`${acc}${sep}(${p})`, sql`(${parts[0]!})`);
}

function conditionToSql(sql: Sql, c: Condition | FilterGroup): Frag | null {
  if (isGroup(c)) {
    const parts = c.conditions.map((x) => conditionToSql(sql, x)).filter((x): x is Frag => x != null);
    return parts.length ? sql`(${join(sql, parts, c.conjunction === "or" ? "OR" : "AND")})` : null;
  }
  if (!isConditionComplete(c)) return null;
  return KIND[c.field]?.(sql, c) ?? null;
}

/** Normaliza un término de búsqueda: minúsculas sin acentos y comodines LIKE escapados. */
export function normalizeSearch(q: string): string[] {
  return q
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .slice(0, 6);
}

/** Condición de ámbito para `leads l`: un país o todos. */
export const inScope = (sql: Sql, scope: Scope): Frag => (scope === ALL ? sql`TRUE` : sql`l.pais = ${scope}`);

/** WHERE completo para `leads l`: ámbito activo (país o todos), más filtros y búsqueda. */
export function buildWhere(sql: Sql, scope: Scope, filter: LeadFilter, q: string, extra: Frag[] = []): Frag {
  const parts: Frag[] = [inScope(sql, scope), ...extra];
  const f = filter.conditions.map((c) => conditionToSql(sql, c)).filter((x): x is Frag => x != null);
  if (f.length) parts.push(join(sql, f, filter.conjunction === "or" ? "OR" : "AND"));

  for (const term of normalizeSearch(q)) {
    const like = `%${term.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    // dígitos: también busca en el teléfono normalizado
    const digits = term.replace(/\D/g, "");
    parts.push(digits.length >= 4 ? sql`(l.search_text LIKE ${like} OR l.telefono_e164 LIKE ${`%${digits}%`})` : sql`l.search_text LIKE ${like}`);
  }
  return parts.length ? sql`WHERE ${join(sql, parts, "AND")}` : sql``;
}
