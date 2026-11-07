import { parsePhoneNumberFromString } from "libphonenumber-js/max";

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

const SPLIT_RE = /\s*(?:;|,|\/|\bor\b|\bou\b)\s*/i;

function normalizeOne(part: string): { e164: string; ext: string | null } | null {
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

export function parsePhone(raw: unknown): ParsedPhone {
  const str = raw == null ? "" : String(raw).trim();
  if (!str) return { raw: null, e164: null, extension: null, extra: [] };

  const results: { e164: string; ext: string | null }[] = [];
  for (const part of str.split(SPLIT_RE)) {
    const n = normalizeOne(part);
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

/** Formato legible norteamericano para la UI: +1 (403) 229-2330 */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  const m = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return m ? `+1 (${m[1]}) ${m[2]}-${m[3]}` : e164;
}
