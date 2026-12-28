import { type FilterField, NONE } from "@/lib/leads/filters";
import { CITY_SOURCE_LABEL, IDIOMA_LABEL, LEAD_TYPE_META, problemFull } from "./labels";
import type { Option } from "./option-list";
import type { Facets } from "./use-leads";

export const FIELD_GROUPS: { label: string; fields: FilterField[] }[] = [
  { label: "Ubicación", fields: ["pais", "provincia", "ciudad", "ciudad_origen"] },
  { label: "Negocio", fields: ["macro_categoria", "categoria_valor", "tipo_lead", "score"] },
  { label: "Contacto", fields: ["has_email", "has_phone", "has_web", "has_facebook", "has_instagram"] },
  { label: "Diagnóstico web", fields: ["n_legales", "problemas", "rastreadores", "rastreadores_sin_aviso", "tiempo_carga", "idioma_web"] },
  { label: "CRM", fields: ["stage_id", "assigned_to", "tags", "last_contact_at", "do_not_contact", "duplicate"] },
];

export function optionsFor(field: FilterField, facets: Facets | undefined): Option[] {
  if (!facets) return [];
  switch (field) {
    case "pais":
      return facets.pais.map((f) => ({ value: f.value, label: f.label, hint: f.value, count: f.count }));
    case "provincia":
      return facets.provincia.map((f) => ({ value: f.value, label: f.label, hint: f.value === f.label ? undefined : f.value, count: f.count }));
    case "ciudad":
      return facets.ciudad.map((f) => ({ value: f.value, label: f.label, hint: (f as { provincia?: string }).provincia, count: f.count }));
    case "macro_categoria":
      return facets.macro_categoria.map((f) => ({ value: f.value, label: f.label, count: f.count }));
    case "categoria_valor":
      return [...facets.categoria_valor]
        .sort((a, b) => a.macro.localeCompare(b.macro) || b.count - a.count)
        .map((f) => ({ value: f.value, label: f.label, group: f.macro, count: f.count }));
    case "tipo_lead":
      return facets.tipo_lead.map((f) => ({ value: f.value, label: LEAD_TYPE_META[f.value]?.label ?? f.value, color: LEAD_TYPE_META[f.value]?.color, count: f.count }));
    case "idioma_web":
      return facets.idioma_web.map((f) => ({ value: f.value, label: IDIOMA_LABEL[f.value] ?? f.value.toUpperCase(), count: f.count }));
    case "problemas":
      return facets.problemas.map((f) => ({ value: f.value, label: problemFull(f.value), count: f.count }));
    case "rastreadores":
    case "rastreadores_sin_aviso":
      return facets.rastreadores.map((f) => ({ value: f.value, label: f.label, count: f.count }));
    case "stage_id":
      return [
        { value: NONE, label: "Sin contactar (fuera del pipeline)", color: "var(--fg-subtle)", count: facets.noStageCount },
        ...facets.stage_id.map((f) => ({ value: f.value, label: f.label, color: f.color, count: f.count })),
      ];
    case "assigned_to":
      return [{ value: NONE, label: "Sin asignar" }, ...facets.assigned_to.map((f) => ({ value: f.value, label: f.label, color: f.color, count: f.count }))];
    case "tags":
      return facets.tags.map((f) => ({ value: f.value, label: f.label, color: f.color, count: f.count }));
    case "ciudad_origen":
      return Object.entries(CITY_SOURCE_LABEL).map(([value, label]) => ({ value, label }));
    default:
      return [];
  }
}

export function labelForValue(field: FilterField, value: string, facets: Facets | undefined): string {
  return optionsFor(field, facets).find((o) => o.value === value)?.label ?? value;
}
