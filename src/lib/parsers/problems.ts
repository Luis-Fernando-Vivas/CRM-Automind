/**
 * Parser de la columna `problemas` (texto separado por "|") y `rastreadores` (separado por comas).
 *
 * "Sin politica de privacidad | Rastreadores sin aviso de cookies (Google Analytics/Tag Manager) | Lenta (6.1s)"
 *   → tags: ["sin_politica_privacidad", "rastreadores_sin_aviso", "lenta"]
 *     trackersWithoutNotice: ["Google Analytics/Tag Manager"], loadTimeSec: 6.1
 */

export const PROBLEM_TAGS = {
  sin_politica_privacidad: "Sin política de privacidad",
  sin_responsable_privacidad: "Política sin responsable de privacidad",
  rastreadores_sin_aviso: "Rastreadores sin aviso de cookies",
  lenta: "Web lenta",
  dns_no_resuelve: "Dominio no resuelve (DNS)",
  sin_https: "Sin HTTPS",
  no_movil: "No adaptada a móvil",
  // Colombia (Ley 1581 de 2012 / Decreto 1377 de 2013)
  sin_politica_tratamiento: "Sin política de tratamiento de datos",
  sin_derechos_titular: "Política sin derechos del titular",
  sin_canal_reclamos: "Política sin canal de consultas y reclamos",
} as const;

export type KnownProblemTag = keyof typeof PROBLEM_TAGS;

export const KNOWN_TRACKERS = [
  "Google Analytics/Tag Manager",
  "Meta Pixel",
  "Microsoft Clarity",
  "Hotjar",
  "TikTok Pixel",
] as const;

export interface ParsedProblems {
  /** Etiquetas canónicas (snake_case). Problemas no reconocidos → "otro:<slug>". */
  tags: string[];
  /** Rastreadores mencionados dentro de "Rastreadores sin aviso de cookies (...)". */
  trackersWithoutNotice: string[];
  /** Tiempo de carga extraído de "Lenta (6.1s)". */
  loadTimeSec: number | null;
}

function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function slug(s: string): string {
  return normalizeText(s).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 60);
}

const MATCHERS: [RegExp, KnownProblemTag][] = [
  [/^sin politica de privacidad/, "sin_politica_privacidad"],
  [/^politica sin responsable/, "sin_responsable_privacidad"],
  [/^rastreadores sin aviso/, "rastreadores_sin_aviso"],
  [/^lenta\b/, "lenta"],
  [/^dominio no resuelve|dns/, "dns_no_resuelve"],
  [/^sin https/, "sin_https"],
  [/^no adaptada a movil/, "no_movil"],
  [/^sin politica de tratamiento/, "sin_politica_tratamiento"],
  [/^politica sin derechos del titular/, "sin_derechos_titular"],
  [/^politica sin canal de (consultas|reclamos)/, "sin_canal_reclamos"],
];

export function parseTrackers(raw: unknown): string[] {
  const str = raw == null ? "" : String(raw);
  const out: string[] = [];
  for (const t of str.split(",")) {
    const v = t.trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

export function parseProblems(raw: unknown): ParsedProblems {
  const str = raw == null ? "" : String(raw).trim();
  const result: ParsedProblems = { tags: [], trackersWithoutNotice: [], loadTimeSec: null };
  if (!str) return result;

  for (const part of str.split("|")) {
    const original = part.trim();
    if (!original) continue;
    const norm = normalizeText(original);
    const match = MATCHERS.find(([re]) => re.test(norm));
    const tag = match ? match[1] : `otro:${slug(original)}`;
    if (!result.tags.includes(tag)) result.tags.push(tag);

    if (tag === "lenta") {
      const m = original.match(/\(\s*([\d]+(?:[.,]\d+)?)\s*s\s*\)/i);
      if (m?.[1]) result.loadTimeSec = Number(m[1].replace(",", "."));
    }
    if (tag === "rastreadores_sin_aviso") {
      const m = original.match(/\(([^)]*)\)/);
      if (m?.[1]) {
        for (const t of parseTrackers(m[1])) {
          if (!result.trackersWithoutNotice.includes(t)) result.trackersWithoutNotice.push(t);
        }
      }
    }
  }
  return result;
}

export function problemLabel(tag: string): string {
  if (tag in PROBLEM_TAGS) return PROBLEM_TAGS[tag as KnownProblemTag];
  if (tag.startsWith("otro:")) {
    const s = tag.slice(5).replace(/_/g, " ");
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  return tag;
}
