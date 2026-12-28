/** Normalización de email, lista de emails, web y código postal. */
import type { Pais } from "@/lib/country";

const EMAIL_RE = /^[a-z0-9._%+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

/** Emails de relleno que aparecen en plantillas web y no son de contacto real. */
const PLACEHOLDER_DOMAINS = new Set([
  "email.com", "example.com", "example.org", "domain.com", "yourdomain.com", "company.com", "mysite.com",
  "yoursite.com", "website.com", "sentry.io", "wixpress.com", "sentry-next.wixpress.com", "test.com",
]);
/** Locales de plantilla en cualquier dominio. */
const PLACEHOLDER_LOCAL = /^(your|yourname|youremail|your\.name|firstname|first\.last|firstname\.lastname|name|example|test)$/i;
/** Nombres genéricos que solo son relleno con un proveedor gratuito (jane@gmail.com); en el dominio del negocio son personas reales. */
const GENERIC_LOCAL = /^(john|jane|johndoe|janedoe|user|email|you|someone|me)$/i;
const FREEMAIL = new Set(["gmail.com", "hotmail.com", "yahoo.com", "outlook.com", "live.com", "icloud.com", "aol.com", "yahoo.ca", "hotmail.ca", "hotmail.es", "yahoo.es", "outlook.es"]);
const FILE_LIKE = /\.(png|jpe?g|gif|webp|svg|css|js)$/i;

export function normalizeEmail(raw: unknown): string | null {
  if (raw == null) return null;
  let s = String(raw).trim().toLowerCase();
  // Restos de HTML escapado: "u003einfo@x.com" (> = ">"), "mailto:"
  s = s.replace(/^(?:u003e|u003c|%3e|%20|mailto:)+/g, "").replace(/[<>"'()[\]]/g, "");
  if (!EMAIL_RE.test(s) || FILE_LIKE.test(s)) return null;
  const [local = "", domain = ""] = s.split("@");
  if (PLACEHOLDER_DOMAINS.has(domain) || PLACEHOLDER_LOCAL.test(local)) return null;
  if (FREEMAIL.has(domain) && GENERIC_LOCAL.test(local)) return null;
  return s;
}

export function parseEmailList(raw: unknown, exclude: (string | null)[] = []): string[] {
  if (raw == null) return [];
  const out: string[] = [];
  const skip = new Set(exclude.filter(Boolean) as string[]);
  for (const part of String(raw).split(/[;,\s|]+/)) {
    const e = normalizeEmail(part);
    if (e && !skip.has(e) && !out.includes(e)) out.push(e);
  }
  return out;
}

export function normalizeWebsite(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    if (!u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export interface ParsedPostal {
  raw: string | null;
  /** "T3C 3S7" si es válido; null si no. */
  postal: string | null;
  /** Forward Sortation Area: primeros 3 caracteres ("T3C"). También se rellena con postales incompletos. */
  fsa: string | null;
}

const POSTAL_RE = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\d[ABCEGHJ-NPRSTV-Z]\d$/;
const FSA_RE = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]$/;

/** Corrige confusiones típicas O/0, I/1, S/5 según la posición (letra-dígito alternos). */
function fixPositions(s: string): string {
  return s
    .split("")
    .map((ch, i) => {
      const wantsDigit = i % 2 === 1;
      if (wantsDigit) return ch === "O" ? "0" : ch === "I" || ch === "L" ? "1" : ch;
      return ch === "0" ? "O" : ch === "1" ? "I" : ch;
    })
    .join("");
}

/** Colombia: código postal de 6 dígitos (2 departamento + 2 zona + 2 distrito). No tiene FSA. */
function parseColombianPostal(original: string): ParsedPostal {
  const first = (original.split(/[;,]/)[0] ?? "").replace(/\D/g, "");
  if (first.length === 6) return { raw: original, postal: first, fsa: null };
  const embedded = original.match(/(?<!\d)(\d{6})(?!\d)/);
  return { raw: original, postal: embedded?.[1] ?? null, fsa: null };
}

export function parsePostal(raw: unknown, country: Pais = "CA"): ParsedPostal {
  if (raw == null) return { raw: null, postal: null, fsa: null };
  const original = String(raw).trim();
  if (!original) return { raw: null, postal: null, fsa: null };
  if (country === "CO") return parseColombianPostal(original);
  // Resto de países: cada uno tiene su formato, se guarda tal cual (sin FSA)
  if (country !== "CA") return { raw: original, postal: original.toUpperCase().slice(0, 20), fsa: null };

  const first = original.split(/[;,]/)[0] ?? "";
  // Quita prefijo de provincia ("AB T0H 1M0") y todo lo que no sea alfanumérico
  const compact = first.toUpperCase().replace(/^[A-Z]{2}\s+(?=[A-Z]\w{2})/, "").replace(/[^A-Z0-9]/g, "");

  const candidates = [compact, fixPositions(compact)];
  for (const c of candidates) {
    if (c.length === 6 && POSTAL_RE.test(c)) return { raw: original, postal: `${c.slice(0, 3)} ${c.slice(3)}`, fsa: c.slice(0, 3) };
  }
  // Postal válido incrustado en un texto más largo ("#1-33775 ESSENDENE AVE, V2S 2H1", "1V6E 3X2")
  const embedded = original.toUpperCase().match(/([ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z])[\s-]?(\d[ABCEGHJ-NPRSTV-Z]\d)(?![A-Z0-9])/);
  if (embedded?.[1] && embedded[2]) return { raw: original, postal: `${embedded[1]} ${embedded[2]}`, fsa: embedded[1] };
  for (const c of candidates) {
    const head = c.slice(0, 3);
    if (FSA_RE.test(head)) return { raw: original, postal: null, fsa: head };
  }
  return { raw: original, postal: null, fsa: null };
}

export function cleanString(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).replace(/\s+/g, " ").trim();
  return s || null;
}
