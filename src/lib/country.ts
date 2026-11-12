/**
 * Países que gestiona el CRM. Cada lead pertenece a uno (`leads.pais`) y toda la interfaz
 * trabaja sobre el país activo, que se guarda en una cookie (cualquier usuario puede cambiarlo).
 */

export const COUNTRIES = ["CA", "CO"] as const;
export type Pais = (typeof COUNTRIES)[number];

export const PAIS_COOKIE = "am_pais";
export const DEFAULT_PAIS: Pais = "CA";

export function parsePais(v: unknown): Pais {
  const s = typeof v === "string" ? v.trim().toUpperCase() : "";
  return (COUNTRIES as readonly string[]).includes(s) ? (s as Pais) : DEFAULT_PAIS;
}

export interface CountryMeta {
  code: Pais;
  name: string;
  /** "Provincia" / "Departamento" */
  region: string;
  regionPlural: string;
  /** Zona horaria de referencia para "hoy" en el tablero. */
  tz: string;
  currency: string;
  currencyLocale: string;
  /** Encuadre inicial del mapa: [[oeste, sur], [este, norte]] */
  bounds: [[number, number], [number, number]];
  /** Coordenadas plausibles; fuera de ellas se descartan al importar. */
  latRange: [number, number];
  lonRange: [number, number];
  /** Normativa de privacidad de referencia (texto corto para la interfaz). */
  privacyLaw: string;
  /** Norma que regula el contacto comercial (consentimiento, "no contactar"). */
  contactLaw: string;
  /** Recordatorio breve sobre esa norma para la ficha del lead (opcional). */
  contactNote?: string;
}

export const COUNTRY_META: Record<Pais, CountryMeta> = {
  CA: {
    code: "CA",
    name: "Canadá",
    region: "Provincia",
    regionPlural: "Provincias",
    tz: "America/Toronto",
    currency: "CAD",
    currencyLocale: "es-CA",
    bounds: [
      [-141, 41.5],
      [-52, 70],
    ],
    latRange: [40, 85],
    lonRange: [-142, -50],
    privacyLaw: "PIPEDA y Ley 25 de Quebec",
    contactLaw: "CASL",
  },
  CO: {
    code: "CO",
    name: "Colombia",
    region: "Departamento",
    regionPlural: "Departamentos",
    tz: "America/Bogota",
    currency: "COP",
    currencyLocale: "es-CO",
    bounds: [
      [-79.5, -4.3],
      [-66.8, 12.6],
    ],
    // Incluye el archipiélago de San Andrés (≈ -81.7, 12.5)
    latRange: [-4.5, 13.6],
    lonRange: [-82, -66.5],
    privacyLaw: "Ley 1581 de 2012 (Habeas Data)",
    contactLaw: "Ley 2300",
    contactNote: "La Ley 2300 de 2023 limita el contacto comercial a lunes–viernes de 7:00 a 19:00 y sábados de 8:00 a 15:00; nunca domingos ni festivos.",
  },
};

export const countryMeta = (p: Pais) => COUNTRY_META[p];

export function formatMoney(n: number, p: Pais): string {
  const m = COUNTRY_META[p];
  return new Intl.NumberFormat(m.currencyLocale, { style: "currency", currency: m.currency, maximumFractionDigits: 0 }).format(Math.round(n));
}
