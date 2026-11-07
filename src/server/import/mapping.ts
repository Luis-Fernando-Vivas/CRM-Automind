import { z } from "zod";

/** Campos canónicos que entiende el importador (las 21 columnas del Excel original). */
export const CANONICAL_FIELDS = [
  "provincia", "region", "ciudad", "nombre", "categoria", "tipo_lead", "web", "email", "otros_emails",
  "telefono", "direccion", "postal", "facebook", "instagram", "n_legales", "problemas", "rastreadores",
  "idioma_web", "lat", "lon", "fuente",
] as const;
export type CanonicalField = (typeof CANONICAL_FIELDS)[number];

export const REQUIRED_FIELDS: CanonicalField[] = ["nombre"];

export const FIELD_LABELS: Record<CanonicalField, string> = {
  provincia: "Provincia (código)", region: "Provincia (nombre)", ciudad: "Ciudad", nombre: "Nombre del negocio",
  categoria: "Categoría (OSM)", tipo_lead: "Tipo de lead", web: "Web", email: "Email", otros_emails: "Otros emails",
  telefono: "Teléfono", direccion: "Dirección", postal: "Código postal", facebook: "Facebook", instagram: "Instagram",
  n_legales: "Nº problemas legales", problemas: "Problemas", rastreadores: "Rastreadores", idioma_web: "Idioma web",
  lat: "Latitud", lon: "Longitud", fuente: "ID fuente (único)",
};

/** Sinónimos para autodetectar columnas de archivos con otras cabeceras. */
const SYNONYMS: Record<CanonicalField, string[]> = {
  provincia: ["provincia", "province", "prov", "province_code", "state"],
  region: ["region", "province_name", "nombre_provincia"],
  ciudad: ["ciudad", "city", "ville", "municipality", "town"],
  nombre: ["nombre", "name", "business", "business_name", "company", "empresa", "nom"],
  categoria: ["categoria", "category", "categorie", "type", "osm_tag"],
  tipo_lead: ["tipo_lead", "lead_type", "tipo"],
  web: ["web", "website", "url", "site", "site_web", "pagina"],
  email: ["email", "e-mail", "correo", "mail", "courriel"],
  otros_emails: ["otros_emails", "other_emails", "emails", "additional_emails"],
  telefono: ["telefono", "teléfono", "phone", "tel", "telephone", "téléphone"],
  direccion: ["direccion", "dirección", "address", "adresse", "street"],
  postal: ["postal", "postal_code", "codigo_postal", "zip", "code_postal", "cp"],
  facebook: ["facebook", "fb"],
  instagram: ["instagram", "ig"],
  n_legales: ["n_legales", "legal_issues", "num_legales"],
  problemas: ["problemas", "problems", "issues", "problemes"],
  rastreadores: ["rastreadores", "trackers"],
  idioma_web: ["idioma_web", "language", "lang", "idioma", "langue"],
  lat: ["lat", "latitude", "latitud"],
  lon: ["lon", "lng", "long", "longitude", "longitud"],
  fuente: ["fuente", "source", "id", "osm_id", "source_id"],
};

export const columnMappingSchema = z.object({
  /** campo canónico → nombre de la cabecera en el archivo de origen (o null si no existe) */
  columns: z.record(z.enum(CANONICAL_FIELDS), z.string().nullable()),
  /** valores constantes para campos ausentes (ej. provincia: "ON" para un CSV de una sola provincia) */
  constants: z.record(z.enum(CANONICAL_FIELDS), z.string()).default({}),
  /** hojas a ignorar (ej. "RESUMEN") */
  skipSheets: z.array(z.string()).default([]),
});
export type ColumnMapping = z.infer<typeof columnMappingSchema>;

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/[\s-]+/g, "_");

export function autoDetectMapping(headers: string[]): ColumnMapping {
  const byNorm = new Map(headers.map((h) => [norm(h), h]));
  const columns = {} as Record<CanonicalField, string | null>;
  for (const field of CANONICAL_FIELDS) {
    const hit = SYNONYMS[field].map(norm).find((s) => byNorm.has(s));
    columns[field] = hit ? (byNorm.get(hit) ?? null) : null;
  }
  return { columns, constants: {}, skipSheets: ["RESUMEN"] };
}

export function applyMapping(raw: Record<string, unknown>, mapping: ColumnMapping): Partial<Record<CanonicalField, unknown>> {
  const out: Partial<Record<CanonicalField, unknown>> = {};
  for (const field of CANONICAL_FIELDS) {
    const src = mapping.columns[field];
    const v = src ? raw[src] : undefined;
    out[field] = v === undefined || v === null || v === "" ? (mapping.constants[field] ?? null) : v;
  }
  return out;
}

export const PROVINCES: Record<string, string> = {
  AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador",
  NS: "Nova Scotia", NT: "Northwest Territories", NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island",
  QC: "Quebec", SK: "Saskatchewan", YT: "Yukon",
};
const PROVINCE_BY_NAME = new Map(Object.entries(PROVINCES).map(([code, name]) => [norm(name), code]));
PROVINCE_BY_NAME.set("quebec", "QC");
PROVINCE_BY_NAME.set("pei", "PE");
PROVINCE_BY_NAME.set("newfoundland", "NL");

export function provinceCode(input: unknown): string | null {
  if (input == null) return null;
  const s = String(input).trim();
  if (!s) return null;
  const up = s.toUpperCase();
  if (up in PROVINCES) return up;
  if (up === "PQ") return "QC";
  if (up === "NF") return "NL";
  return PROVINCE_BY_NAME.get(norm(s)) ?? null;
}
