/**
 * Modelo de filtros del explorador de Leads, compartido por cliente y servidor.
 *
 *   { conjunction: "and" | "or", conditions: [Condition | Group] }
 *
 * Los grupos admiten un nivel de anidamiento (p. ej. A AND (B OR C)).
 */
import { z } from "zod";

export const FILTER_FIELDS = {
  pais: { label: "País", kind: "enum" },
  provincia: { label: "Provincia", kind: "enum" },
  ciudad: { label: "Ciudad", kind: "enum" },
  macro_categoria: { label: "Macro-categoría", kind: "enum" },
  categoria_valor: { label: "Categoría", kind: "enum" },
  tipo_lead: { label: "Tipo de lead", kind: "enum" },
  has_email: { label: "Tiene email", kind: "bool" },
  has_phone: { label: "Tiene teléfono", kind: "bool" },
  has_web: { label: "Tiene web", kind: "bool" },
  has_facebook: { label: "Tiene Facebook", kind: "bool" },
  has_instagram: { label: "Tiene Instagram", kind: "bool" },
  n_legales: { label: "Nº problemas legales", kind: "range" },
  score: { label: "Lead score", kind: "range" },
  problemas: { label: "Problemas", kind: "array" },
  rastreadores: { label: "Rastreadores", kind: "array" },
  rastreadores_sin_aviso: { label: "Rastreadores sin aviso", kind: "array" },
  idioma_web: { label: "Idioma web", kind: "enum" },
  tiempo_carga: { label: "Velocidad de carga (s)", kind: "range" },
  stage_id: { label: "Estado en el pipeline", kind: "enum" },
  assigned_to: { label: "Vendedor asignado", kind: "enum" },
  tags: { label: "Etiquetas", kind: "array" },
  last_contact_at: { label: "Último contacto", kind: "date" },
  duplicate: { label: "Duplicado probable", kind: "bool" },
  do_not_contact: { label: "No contactar", kind: "bool" },
  ciudad_origen: { label: "Origen de la ciudad", kind: "enum" },
} as const;

export type FilterField = keyof typeof FILTER_FIELDS;
export type FilterKind = (typeof FILTER_FIELDS)[FilterField]["kind"];
const FIELD_KEYS = Object.keys(FILTER_FIELDS) as [FilterField, ...FilterField[]];

export const OPERATORS = {
  enum: ["in", "not_in", "is_empty", "not_empty"],
  bool: ["is_true", "is_false"],
  range: ["between", "gte", "lte", "is_empty", "not_empty"],
  array: ["any", "all", "none", "is_empty", "not_empty"],
  date: ["after", "before", "within_days", "older_than_days", "is_empty", "not_empty"],
} as const;

export const OPERATOR_LABELS: Record<string, string> = {
  in: "es", not_in: "no es", is_empty: "está vacío", not_empty: "no está vacío", is_true: "sí", is_false: "no",
  between: "entre", gte: "≥", lte: "≤", any: "contiene alguno", all: "contiene todos", none: "no contiene",
  after: "después de", before: "antes de", within_days: "en los últimos (días)", older_than_days: "hace más de (días)",
};

export type Operator = (typeof OPERATORS)[FilterKind][number];

/** Sentinel para "sin valor" en campos enum (sin etapa, sin vendedor, sin idioma…). */
export const NONE = "__none__";

const scalar = z.union([z.string().max(200), z.number()]);

export const conditionSchema = z.object({
  id: z.string().max(40).optional(),
  field: z.enum(FIELD_KEYS),
  op: z.string().max(30),
  value: z.union([scalar, z.array(scalar).max(500), z.tuple([z.number().nullable(), z.number().nullable()])]).optional().nullable(),
});
export type Condition = z.infer<typeof conditionSchema>;

export const groupSchema = z.object({
  id: z.string().max(40).optional(),
  conjunction: z.enum(["and", "or"]),
  conditions: z.array(conditionSchema).max(30),
});

export const filterSchema = z.object({
  conjunction: z.enum(["and", "or"]).default("and"),
  conditions: z.array(z.union([conditionSchema, groupSchema])).max(30).default([]),
});
export type LeadFilter = z.infer<typeof filterSchema>;
export type FilterGroup = z.infer<typeof groupSchema>;

export const isGroup = (c: Condition | FilterGroup): c is FilterGroup => "conjunction" in c;

export const SORTABLE = [
  "nombre", "score", "provincia", "ciudad", "categoria_label", "macro_categoria", "tipo_lead", "n_legales",
  "tiempo_carga", "last_contact_at", "next_follow_up_at", "created_at", "stage", "assigned",
] as const;
export type SortableColumn = (typeof SORTABLE)[number];

export const sortSchema = z.array(z.object({ id: z.enum(SORTABLE), desc: z.boolean() })).max(5).default([{ id: "score", desc: true }]);

export const leadsQuerySchema = z.object({
  filter: filterSchema.default({ conjunction: "and", conditions: [] }),
  q: z.string().max(200).default(""),
  sort: sortSchema,
  offset: z.number().int().min(0).max(1_000_000).default(0),
  limit: z.number().int().min(1).max(500).default(100),
});
export type LeadsQuery = z.infer<typeof leadsQuerySchema>;

export const selectionSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("ids"), ids: z.array(z.number().int().positive()).min(1).max(200_000) }),
  z.object({
    mode: z.literal("filter"),
    filter: filterSchema,
    q: z.string().max(200).default(""),
    excludeIds: z.array(z.number().int().positive()).max(10_000).default([]),
  }),
]);
export type Selection = z.infer<typeof selectionSchema>;

export const EMPTY_FILTER: LeadFilter = { conjunction: "and", conditions: [] };

/** Una condición está "completa" (aplicable) si su operador no requiere valor o tiene un valor. */
export function isConditionComplete(c: Condition): boolean {
  if (["is_empty", "not_empty", "is_true", "is_false"].includes(c.op)) return true;
  if (c.value == null) return false;
  if (Array.isArray(c.value)) {
    if (c.op === "between") return c.value.some((v) => v != null);
    return c.value.length > 0;
  }
  return c.value !== "";
}

export function countActiveConditions(f: LeadFilter): number {
  return f.conditions.reduce((n, c) => n + (isGroup(c) ? c.conditions.filter(isConditionComplete).length : isConditionComplete(c) ? 1 : 0), 0);
}
