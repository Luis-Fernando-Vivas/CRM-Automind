/**
 * Normalización de enlaces de Facebook e Instagram.
 *
 * Casos reales observados en el Excel:
 *  - URL completa (con/sin esquema, www., m., web., business.)
 *  - handle suelto ("arttimemoncton", "@salonbowie"), ID numérico ("100094224411744")
 *  - rutas relativas ("share/1CMVs3bfeE", "people/Nombre/1000…", "p/Nombre-1000…")
 *  - redirecciones (yellowpages ?redirect=, google ?url=, l.facebook.com ?u=)
 *  - enlaces de Instagram dentro de la columna facebook (y viceversa)
 *  - enlaces que no son de ninguna red (linktr.ee, yelp, skipthedishes) → se descartan como URL social
 */

export type SocialPlatform = "facebook" | "instagram" | "other";

export interface ParsedSocial {
  raw: string | null;
  url: string | null;
  platform: SocialPlatform | null;
}

const EMPTY: ParsedSocial = { raw: null, url: null, platform: null };
const REDIRECT_PARAMS = ["redirect", "url", "u", "q", "target"];
const TRACKING_PARAMS = /^(ref|fref|hl|igshid|igsh|utm_[a-z]+|mibextid|g|rdid|share_url|locale|_rdr|sk)$/i;

function tryUrl(s: string): URL | null {
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
}

/** Desenrolla redirecciones de buscadores/directorios (hasta 3 niveles). */
function unwrapRedirect(url: URL, depth = 0): URL {
  if (depth > 3) return url;
  const host = url.hostname.toLowerCase();
  const isRedirector =
    /(^|\.)yellowpages\.ca$/.test(host) || /(^|\.)google\.[a-z.]+$/.test(host) || host === "l.facebook.com" || host === "lm.facebook.com" || host === "l.instagram.com";
  if (!isRedirector) return url;
  for (const p of REDIRECT_PARAMS) {
    const v = url.searchParams.get(p);
    if (v && /^https?:\/\//i.test(v)) {
      const inner = tryUrl(v);
      if (inner) return unwrapRedirect(inner, depth + 1);
    }
  }
  return url;
}

function platformOf(host: string): SocialPlatform {
  const h = host.toLowerCase().replace(/^www\./, "");
  if (/(^|\.)(facebook\.com|fb\.com|fb\.me)$/.test(h)) return "facebook";
  if (/(^|\.)(instagram\.com|instagr\.am|ig\.me)$/.test(h)) return "instagram";
  return "other";
}

function cleanSearch(url: URL): string {
  const keep = new URLSearchParams();
  url.searchParams.forEach((v, k) => {
    if (!TRACKING_PARAMS.test(k)) keep.append(k, v);
  });
  const qs = keep.toString();
  return qs ? `?${qs}` : "";
}

function canonicalFacebook(url: URL): string {
  let path = url.pathname.replace(/\/{2,}/g, "/");
  if (path === "/profile.php") {
    const id = url.searchParams.get("id");
    return id ? `https://www.facebook.com/profile.php?id=${id}` : "https://www.facebook.com/";
  }
  path = path.replace(/\/+$/, "");
  return `https://www.facebook.com${path}${cleanSearch(url)}`;
}

function canonicalInstagram(url: URL): string {
  const h = url.hostname.toLowerCase();
  let path = url.pathname.replace(/\/{2,}/g, "/").replace(/\/+$/, "");
  if (h === "ig.me" || h.endsWith(".ig.me")) {
    // ig.me/m/<handle>
    const handle = path.split("/").filter(Boolean).pop();
    return handle ? `https://www.instagram.com/${handle}/` : "https://www.instagram.com/";
  }
  if (!path) return "https://www.instagram.com/";
  return `https://www.instagram.com${path}/`;
}

function toCanonical(url: URL): ParsedSocial["url"] {
  const p = platformOf(url.hostname);
  if (p === "facebook") return canonicalFacebook(url);
  if (p === "instagram") return canonicalInstagram(url);
  return null;
}

function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

const HANDLE_RE = /^@?[A-Za-z0-9._-]{1,100}$/;
const FB_RELATIVE_RE = /^(share|people|p|pages|pg|groups|profile\.php)(\/|\?|$)/i;

/** Normaliza un valor de la columna `facebook`. Puede devolver platform "instagram" si el enlace es de IG. */
export function parseFacebook(raw: unknown): ParsedSocial {
  const str = raw == null ? "" : String(raw).trim();
  if (!str) return EMPTY;

  // ID numérico de página/perfil
  if (/^\d{5,20}$/.test(str)) return { raw: str, url: `https://www.facebook.com/profile.php?id=${str}`, platform: "facebook" };
  // Rutas relativas de facebook ("share/1CMVs3bfeE", "people/X/123", "p/Nombre-123")
  if (FB_RELATIVE_RE.test(str)) {
    const u = tryUrl(`www.facebook.com/${str.replace(/^\/+/, "")}`);
    return u ? { raw: str, url: canonicalFacebook(u), platform: "facebook" } : { raw: str, url: null, platform: null };
  }
  // Slug de página con ID: "YEG-Home-Buyers/100065072106015", "Distillerie-Cap-aux-péchés-100089305693943"
  if (!/\s/.test(str) && !str.includes(".") && (/^[^/?#]+\/\d{6,}\/?$/.test(str) || /^[^/?#]+-\d{10,}$/.test(str))) {
    return { raw: str, url: `https://www.facebook.com/${encodeURI(decodeSafe(str)).replace(/\/$/, "")}`, platform: "facebook" };
  }
  // Handle simple ("arttimemoncton")
  if (HANDLE_RE.test(str) && !str.includes(".") ) {
    return { raw: str, url: `https://www.facebook.com/${str.replace(/^@/, "")}`, platform: "facebook" };
  }
  // Handle con puntos ("london.barbers") pero sin dominio conocido
  if (HANDLE_RE.test(str) && !/\.(com|ca|net|org|me|am|ee|io)$/i.test(str)) {
    return { raw: str, url: `https://www.facebook.com/${str.replace(/^@/, "")}`, platform: "facebook" };
  }

  const url = tryUrl(str);
  if (!url) return { raw: str, url: null, platform: null };
  const final = unwrapRedirect(url);
  const platform = platformOf(final.hostname);
  return { raw: str, url: toCanonical(final), platform };
}

/** Normaliza un valor de la columna `instagram`. Puede devolver platform "facebook" si el enlace es de FB. */
export function parseInstagram(raw: unknown): ParsedSocial {
  const str = raw == null ? "" : String(raw).trim();
  if (!str) return EMPTY;

  if (HANDLE_RE.test(str) && !/\.(com|ca|net|org|me|am|ee|io)$/i.test(str)) {
    const handle = str.replace(/^@/, "");
    return { raw: str, url: `https://www.instagram.com/${handle}/`, platform: "instagram" };
  }
  const url = tryUrl(str);
  if (!url || !url.hostname.includes(".")) return { raw: str, url: null, platform: null };
  const final = unwrapRedirect(url);
  const platform = platformOf(final.hostname);
  return { raw: str, url: toCanonical(final), platform };
}

/**
 * Resuelve ambas columnas a la vez, reubicando enlaces mal colocados
 * (p. ej. un instagram.com en la columna facebook).
 */
export function resolveSocials(fbRaw: unknown, igRaw: unknown): {
  facebookRaw: string | null;
  facebookUrl: string | null;
  instagramRaw: string | null;
  instagramUrl: string | null;
} {
  const fb = parseFacebook(fbRaw);
  const ig = parseInstagram(igRaw);
  let facebookUrl: string | null = null;
  let instagramUrl: string | null = null;

  for (const s of [fb, ig]) {
    if (s.platform === "facebook" && s.url && !facebookUrl) facebookUrl = s.url;
    if (s.platform === "instagram" && s.url && !instagramUrl) instagramUrl = s.url;
  }
  return { facebookRaw: fb.raw, facebookUrl, instagramRaw: ig.raw, instagramUrl };
}
