import { z } from "zod";
import { COUNTRIES, COUNTRY_META, hasRegionCatalog, isPais, type Pais } from "@/lib/country";

/** Campos canónicos que entiende el importador (las 21 columnas del Excel original y el país). */
export const CANONICAL_FIELDS = [
  "pais", "provincia", "region", "ciudad", "nombre", "categoria", "tipo_lead", "web", "email", "otros_emails",
  "telefono", "direccion", "postal", "facebook", "instagram", "n_legales", "problemas", "rastreadores",
  "idioma_web", "lat", "lon", "fuente",
] as const;
export type CanonicalField = (typeof CANONICAL_FIELDS)[number];

export const REQUIRED_FIELDS: CanonicalField[] = ["nombre"];

export const FIELD_LABELS: Record<CanonicalField, string> = {
  pais: "País",
  provincia: "Provincia / departamento (código)", region: "Provincia / departamento (nombre)", ciudad: "Ciudad", nombre: "Nombre del negocio",
  categoria: "Categoría (OSM)", tipo_lead: "Tipo de lead", web: "Web", email: "Email", otros_emails: "Otros emails",
  telefono: "Teléfono", direccion: "Dirección", postal: "Código postal", facebook: "Facebook", instagram: "Instagram",
  n_legales: "Nº problemas legales", problemas: "Problemas", rastreadores: "Rastreadores", idioma_web: "Idioma web",
  lat: "Latitud", lon: "Longitud", fuente: "ID fuente (único)",
};

/** Sinónimos para autodetectar columnas de archivos con otras cabeceras. */
const SYNONYMS: Record<CanonicalField, string[]> = {
  pais: ["pais", "country", "country_code", "codigo_pais", "pays"],
  provincia: ["provincia", "province", "prov", "province_code", "state", "depto", "cod_departamento", "codigo_departamento"],
  region: ["region", "province_name", "nombre_provincia", "departamento", "nombre_departamento", "estado"],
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
  const up = s.toUpperCase().replace(/^CA-/, "");
  if (up in PROVINCES) return up;
  if (up === "PQ") return "QC";
  if (up === "NF") return "NL";
  return PROVINCE_BY_NAME.get(norm(s)) ?? null;
}

/**
 * Departamentos de Colombia: código ISO 3166-2 sin el prefijo "CO-" → nombre (tal como lo trae
 * el Excel de origen). "NA" agrupa los leads sin departamento identificado.
 */
export const CO_DEPARTMENTS: Record<string, string> = {
  AMA: "Amazonas", ANT: "Antioquia", ARA: "Arauca", ATL: "Atlántico", BOL: "Bolívar", BOY: "Boyacá",
  CAL: "Caldas", CAQ: "Caquetá", CAS: "Casanare", CAU: "Cauca", CES: "Cesar", CHO: "Chocó", COR: "Córdoba",
  CUN: "Cundinamarca", DC: "Bogotá, Distrito Capital", GUA: "Guainía", GUV: "Guaviare", HUI: "Huila",
  LAG: "La Guajira", MAG: "Magdalena", MET: "Meta", NAR: "Nariño", NSA: "Norte de Santander", PUT: "Putumayo",
  QUI: "Quindío", RIS: "Risaralda", SAP: "Archipiélago de San Andrés, Providencia y Santa Catalina",
  SAN: "Santander", SUC: "Sucre", TOL: "Tolima", VAC: "Valle del Cauca", VAU: "Vaupés", VID: "Vichada",
  NA: "Sin departamento",
};
const CO_BY_NAME = new Map(Object.entries(CO_DEPARTMENTS).map(([code, name]) => [norm(name), code]));
for (const [alias, code] of [
  ["bogota", "DC"], ["bogota_d.c.", "DC"], ["bogota_dc", "DC"], ["distrito_capital", "DC"], ["santafe_de_bogota_d.c", "DC"],
  ["san_andres", "SAP"], ["san_andres_y_providencia", "SAP"], ["archipielago_de_san_andres_providencia_y_santa_catalina", "SAP"],
  ["valle", "VAC"], ["guajira", "LAG"], ["norte_santander", "NSA"],
] as const) CO_BY_NAME.set(alias, code);

/** Código de departamento colombiano a partir de "CO-ANT", "ANT" (solo con prefijo o 3 letras conocidas) o el nombre. */
export function departmentCode(input: unknown): string | null {
  if (input == null) return null;
  const s = String(input).trim();
  if (!s) return null;
  const up = s.toUpperCase();
  if (up.startsWith("CO-")) {
    const code = up.slice(3);
    return code in CO_DEPARTMENTS ? code : null;
  }
  // Sin prefijo solo se aceptan los de 3 letras: los de 2 ("DC", "NA") chocarían con otros usos
  if (up.length === 3 && up in CO_DEPARTMENTS) return up;
  return CO_BY_NAME.get(norm(s).replace(/,/g, "")) ?? CO_BY_NAME.get(norm(s)) ?? null;
}

/** Nombres de país en español, inglés y francés → código. */
const COUNTRY_BY_NAME = new Map<string, Pais>();
for (const code of COUNTRIES) {
  COUNTRY_BY_NAME.set(norm(COUNTRY_META[code].name), code);
  for (const locale of ["es", "en", "fr"]) {
    const name = new Intl.DisplayNames([locale], { type: "region" }).of(code);
    if (name) COUNTRY_BY_NAME.set(norm(name), code);
  }
}
for (const [alias, code] of [
  ["usa", "US"], ["eeuu", "US"], ["ee.uu.", "US"], ["estados_unidos_de_america", "US"], ["united_states_of_america", "US"],
  ["uk", "GB"], ["inglaterra", "GB"], ["england", "GB"], ["holanda", "NL"], ["mejico", "MX"],
] as const) COUNTRY_BY_NAME.set(alias, code);

/** Código de país a partir de "MX", "México", "Mexico"… */
export function countryCode(input: unknown): Pais | null {
  if (input == null) return null;
  const s = String(input).trim();
  const up = s.toUpperCase();
  return isPais(up) ? up : (COUNTRY_BY_NAME.get(norm(s)) ?? null);
}

/** Código de los leads sin región identificada. */
export const NO_REGION = "NA";

/** ¿Falta indicar la provincia? Solo es obligatoria si el país no la admite como texto libre. */
export function isRegionMissing(m: ColumnMapping): boolean {
  if (m.columns.provincia || m.columns.region || m.constants.provincia || m.columns.pais) return false;
  const pais = countryCode(m.constants.pais);
  return !pais || hasRegionCatalog(pais);
}

export interface ResolvedRegion {
  pais: Pais;
  code: string;
  name: string;
}

/**
 * Resuelve país + provincia/departamento desde las columnas de código y nombre.
 * El país lo decide el propio dato ("CO-ANT", "Antioquia", "ON", "Ontario");
 * Si `country` viene indicado (columna, valor fijo o formulario) manda sobre el dato. En los países
 * sin catálogo la región es texto libre y opcional: su nombre sirve también de código.
 */
export function resolveRegion(codeInput: unknown, nameInput: unknown, country?: Pais | null): ResolvedRegion | null {
  const tryCa = () => {
    const c = provinceCode(codeInput) ?? provinceCode(nameInput);
    return c ? { pais: "CA" as const, code: c, name: PROVINCES[c] ?? c } : null;
  };
  const tryCo = () => {
    const c = departmentCode(codeInput) ?? departmentCode(nameInput);
    if (!c && country === "CO") {
      // Con el país fijado, también valen los códigos cortos sin prefijo ("DC", "NA")
      const up = codeInput == null ? "" : String(codeInput).trim().toUpperCase();
      if (up in CO_DEPARTMENTS) return { pais: "CO" as const, code: up, name: CO_DEPARTMENTS[up]! };
    }
    return c ? { pais: "CO" as const, code: c, name: CO_DEPARTMENTS[c] ?? c } : null;
  };
  if (country === "CA") return tryCa();
  if (country === "CO") return tryCo();
  if (country) {
    // Sin comas: los enlaces ?provincia=A,B las usan como separador
    const clean = (v: unknown) => (v == null ? "" : String(v).replace(/[\s,]+/g, " ").trim().slice(0, 80));
    const name = clean(nameInput) || clean(codeInput);
    return name && name !== NO_REGION ? { pais: country, code: name, name } : { pais: country, code: NO_REGION, name: "Sin región" };
  }
  return tryCa() ?? tryCo();
}

/** Nombres válidos de provincia o departamento (para marcar regiones no estándar en el reporte). */
export const KNOWN_REGION_NAMES = new Set([...Object.values(PROVINCES), ...Object.values(CO_DEPARTMENTS)]);
