import { PROBLEM_TAGS } from "@/lib/parsers/problems";
import { problemLabel } from "@/lib/parsers/problems";

/** Cuatro tipos que hay que distinguir: punto de estado pequeño y tonos apagados, nunca rojo (no es un error). */
export const LEAD_TYPE_META: Record<string, { label: string; color: string; short: string }> = {
  fallo_privacidad: { label: "Fallo de privacidad", short: "Privacidad", color: "var(--accent)" },
  web_caida: { label: "Web caída", short: "Web caída", color: "var(--warning)" },
  solo_red_social: { label: "Solo red social", short: "Solo redes", color: "#5b8a8a" },
  sin_web: { label: "Sin web", short: "Sin web", color: "var(--fg-subtle)" },
};

export const PROBLEM_SHORT: Record<string, string> = {
  sin_politica_privacidad: "Sin política",
  sin_responsable_privacidad: "Sin responsable",
  rastreadores_sin_aviso: "Rastreo sin aviso",
  lenta: "Lenta",
  dns_no_resuelve: "DNS caído",
  sin_https: "Sin HTTPS",
  no_movil: "No móvil",
  sin_politica_tratamiento: "Sin política",
  sin_derechos_titular: "Sin derechos titular",
  sin_canal_reclamos: "Sin canal reclamos",
};

export const problemShort = (t: string) => PROBLEM_SHORT[t] ?? problemLabel(t);
export const problemFull = (t: string) => (t in PROBLEM_TAGS ? PROBLEM_TAGS[t as keyof typeof PROBLEM_TAGS] : problemLabel(t));

export const IDIOMA_LABEL: Record<string, string> = { en: "Inglés", fr: "Francés", es: "Español", __none__: "Sin dato" };

export const CITY_SOURCE_LABEL: Record<string, string> = { original: "Original", postal: "Inferida por código postal", geo: "Inferida por ubicación" };

/** El color del score significa la banda: acento solo para los calientes, el resto en neutros. */
export const SCORE_BAND = {
  hot: { label: "Caliente", color: "var(--accent)" },
  warm: { label: "Templado", color: "var(--warning)" },
  mild: { label: "Tibio", color: "var(--fg-muted)" },
  cold: { label: "Frío", color: "var(--fg-subtle)" },
} as const;
