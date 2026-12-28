import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import type { Pais } from "@/lib/country";

export interface ParsedPhone {
  /** Valor original tal cual venía en el Excel. */
  raw: string | null;
  /** Primer número válido en formato E.164 (+14032292330). */
  e164: string | null;
  /** Extensión del número principal, si la hay ("x15", "ext. 102"). */
  extension: string | null;
  /** Resto de números válidos en E.164 (el campo puede traer varios separados por ; , /). */
  extra: string[];
}

const SPLIT_RE = /\s*(?:;|,|\/|:|\bor\b|\bou\b|\by\b)\s*/i;

/**
 * Colombia (plan de numeración de 2021): móviles 3XX XXX XXXX y fijos 60X XXX XXXX.
 * Los fijos antiguos ("+57 1 3902629", "(4) 444 5555") se pasan al formato nuevo anteponiendo "60".
 */
function colombianCandidate(s: string, digits: string): string | null {
  let d = digits;
  if (s.trim().startsWith("+") || (d.length === 12 && d.startsWith("57"))) {
    if (!d.startsWith("57")) return null;
    d = d.slice(2);
  } else if (d.startsWith("0057")) {
    d = d.slice(4);
  }
  if (d.length === 10 && (d.startsWith("3") || d.startsWith("60"))) return `+57${d}`;
  // Fijo antiguo: indicativo de 1 dígito (1–8) + 7 dígitos
  if (d.length === 8 && /^[1-8]/.test(d)) return `+5760${d}`;
  // Indicativo antiguo delante de un móvil ("+57 2 3022058650")
  if (d.length === 11 && /^[1-8]3/.test(d)) return `+57${d.slice(1)}`;
  // Fijo local de 7 dígitos sin indicativo: no se puede saber la ciudad
  return d.length >= 8 ? `+57${d}` : null;
}

function normalizeOne(part: string, country: Pais = "CA"): { e164: string; ext: string | null } | null {
  let s = part.trim();
  if (!s) return null;
  // "+1-604-931-2008 ext. 102" / "x15" / "poste 3"
  let ext: string | null = null;
  const extMatch = s.match(/\s*(?:ext\.?|extension|x|poste|#)\s*(\d{1,6})\s*$/i);
  if (extMatch && extMatch.index !== undefined) {
    ext = extMatch[1] ?? null;
    s = s.slice(0, extMatch.index);
  }
  const digits = s.replace(/\D/g, "");
  // Colombia, salvo que el número traiga otro prefijo internacional explícito (+1, +34…)
  if (country === "CO" && !/^\+(?!57)/.test(s)) {
    const co = colombianCandidate(s, digits);
    if (!co) return null;
    const pn = parsePhoneNumberFromString(co, "CO");
    if (!pn || !pn.isPossible()) return null;
    return { e164: pn.number, ext: ext ?? pn.ext ?? null };
  }
  if (country !== "CA" && country !== "CO") {
    const pn = parsePhoneNumberFromString(s, country);
    if (!pn || !pn.isPossible()) return null;
    return { e164: pn.number, ext: ext ?? pn.ext ?? null };
  }
  // Números norteamericanos sin prefijo internacional: 10 dígitos o 11 empezando por 1
  let candidate = s;
  if (!s.trim().startsWith("+")) {
    if (digits.length === 10) candidate = `+1${digits}`;
    else if (digits.length === 11 && digits.startsWith("1")) candidate = `+${digits}`;
  } else if (/^\+1\d{10}$/.test(`+${digits}`) === false && digits.length === 10) {
    // "+403..." sin el 1
    candidate = `+1${digits}`;
  }
  const pn = parsePhoneNumberFromString(candidate, "CA");
  if (!pn || !pn.isPossible()) return null;
  return { e164: pn.number, ext: ext ?? pn.ext ?? null };
}

export function parsePhone(raw: unknown, country: Pais = "CA"): ParsedPhone {
  const str = raw == null ? "" : String(raw).trim();
  if (!str) return { raw: null, e164: null, extension: null, extra: [] };

  const results: { e164: string; ext: string | null }[] = [];
  for (const part of str.split(SPLIT_RE)) {
    const n = normalizeOne(part, country);
    if (n && !results.some((r) => r.e164 === n.e164)) results.push(n);
  }
  const [first, ...rest] = results;
  return {
    raw: str,
    e164: first?.e164 ?? null,
    extension: first?.ext ?? null,
    extra: rest.map((r) => r.e164),
  };
}

/** Formato legible para la UI: +1 (403) 229-2330, +57 320 920 5921, +34 912 34 56 78 */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  const m = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (m) return `+1 (${m[1]}) ${m[2]}-${m[3]}`;
  const co = e164.match(/^\+57(\d{3})(\d{3})(\d{4})$/);
  if (co) return `+57 ${co[1]} ${co[2]} ${co[3]}`;
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}
