/**
 * Transformación pura de una fila de origen (ya mapeada a campos canónicos)
 * en un registro listo para insertar en `leads`, más la lista de incidencias.
 */
import { createHash } from "node:crypto";
import { parseCategory } from "@/lib/parsers/category";
import { cleanString, normalizeEmail, normalizeWebsite, parseEmailList, parsePostal } from "@/lib/parsers/contact";
import { parsePhone } from "@/lib/parsers/phone";
import { parseProblems, parseTrackers } from "@/lib/parsers/problems";
import { resolveSocials } from "@/lib/parsers/social";
import { LEAD_TYPES, type LeadType } from "@/lib/scoring";
import { COUNTRY_META, type Pais } from "@/lib/country";
import { type CanonicalField, countryCode, resolveRegion } from "./mapping";

export interface LeadRow {
  fuente: string;
  pais: Pais;
  provincia: string;
  region: string;
  ciudad: string | null;
  ciudad_origen: "original" | null;
  direccion: string | null;
  postal_raw: string | null;
  postal: string | null;
  fsa: string | null;
  lat: number | null;
  lon: number | null;
  nombre: string;
  categoria_raw: string | null;
  categoria_clave: string | null;
  categoria_valor: string | null;
  categoria_label: string;
  macro_categoria: string;
  tipo_lead: LeadType;
  web: string | null;
  email: string | null;
  otros_emails: string[];
  telefono_raw: string | null;
  telefono_e164: string | null;
  telefono_ext: string | null;
  telefonos_extra: string[];
  facebook_raw: string | null;
  facebook_url: string | null;
  instagram_raw: string | null;
  instagram_url: string | null;
  n_legales: number | null;
  problemas_raw: string | null;
  problemas: string[];
  rastreadores: string[];
  rastreadores_sin_aviso: string[];
  tiempo_carga: number | null;
  idioma_web: string | null;
}

export const LEAD_ROW_COLUMNS = [
  "fuente", "pais", "provincia", "region", "ciudad", "ciudad_origen", "direccion", "postal_raw", "postal", "fsa", "lat", "lon",
  "nombre", "categoria_raw", "categoria_clave", "categoria_valor", "categoria_label", "macro_categoria", "tipo_lead",
  "web", "email", "otros_emails", "telefono_raw", "telefono_e164", "telefono_ext", "telefonos_extra", "facebook_raw",
  "facebook_url", "instagram_raw", "instagram_url", "n_legales", "problemas_raw", "problemas", "rastreadores",
  "rastreadores_sin_aviso", "tiempo_carga", "idioma_web",
] as const satisfies readonly (keyof LeadRow)[];

export interface RowIssue {
  level: "error" | "warning";
  field: CanonicalField | null;
  message: string;
}

export type TransformResult = { ok: true; row: LeadRow; issues: RowIssue[] } | { ok: false; issues: RowIssue[] };

function toNumber(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", ".").trim());
  return Number.isFinite(n) ? n : null;
}

function inferLeadType(r: { web: string | null; facebook: string | null; instagram: string | null; problemas: string[] }): LeadType {
  if (r.problemas.includes("dns_no_resuelve")) return "web_caida";
  if (r.web) return "fallo_privacidad";
  if (r.facebook || r.instagram) return "solo_red_social";
  return "sin_web";
}

function normalizeIdioma(v: unknown): string | null {
  const s = cleanString(v)?.toLowerCase() ?? null;
  if (!s) return null;
  return s.slice(0, 2);
}

/** Clave de reserva cuando el archivo no trae `fuente`: hash estable de los datos identificativos. */
function syntheticKey(nombre: string, direccion: string | null, postal: string | null, telefono: string | null): string {
  const h = createHash("sha1").update([nombre, direccion, postal, telefono].map((x) => (x ?? "").toLowerCase().trim()).join("|")).digest("hex");
  return `gen:${h.slice(0, 20)}`;
}

export function transformRow(input: Partial<Record<CanonicalField, unknown>>): TransformResult {
  const issues: RowIssue[] = [];
  const warn = (field: CanonicalField, message: string) => issues.push({ level: "warning", field, message });
  const fail = (field: CanonicalField | null, message: string): TransformResult => {
    issues.push({ level: "error", field, message });
    return { ok: false, issues };
  };

  // --- Identidad y ubicación -------------------------------------------------
  const nombre = cleanString(input.nombre);
  if (!nombre) return fail("nombre", "Fila sin nombre de negocio");

  const paisRaw = cleanString(input.pais);
  const paisFijo = countryCode(paisRaw);
  if (paisRaw && !paisFijo) return fail("pais", `País no reconocido: "${paisRaw}"`);
  const loc = resolveRegion(input.provincia, input.region, paisFijo);
  const locRaw = cleanString(input.provincia) ?? cleanString(input.region);
  if (!loc) return fail("provincia", locRaw ? `Provincia o departamento no reconocido: "${locRaw}"` : "Falta la provincia o el departamento");
  const { pais, code: provincia, name: region } = loc;
  const country = COUNTRY_META[pais];

  const direccion = cleanString(input.direccion);
  const postal = parsePostal(input.postal, pais);
  if (postal.raw && !postal.postal) warn("postal", `Código postal no válido: "${postal.raw}"${postal.fsa ? ` (se usa FSA ${postal.fsa})` : ""}`);

  let lat = toNumber(input.lat);
  let lon = toNumber(input.lon);
  if (lat != null && lon != null) {
    // Coordenadas fuera del país del lead → descartar.
    if (lat < country.latRange[0] || lat > country.latRange[1] || lon < country.lonRange[0] || lon > country.lonRange[1]) {
      warn("lat", `Coordenadas fuera de ${country.name} (${lat}, ${lon})`);
      lat = null;
      lon = null;
    }
  } else if (lat != null || lon != null) {
    lat = null;
    lon = null;
  }

  const ciudad = cleanString(input.ciudad);

  // --- Contacto ---------------------------------------------------------------
  const emailRaw = cleanString(input.email);
  const email = normalizeEmail(emailRaw);
  if (emailRaw && !email) warn("email", `Email descartado (inválido o de plantilla): "${emailRaw}"`);
  const otrosEmails = parseEmailList(input.otros_emails, [email]);

  const phone = parsePhone(input.telefono, pais);
  if (phone.raw && !phone.e164) warn("telefono", `Teléfono no normalizable a E.164: "${phone.raw}"`);

  const webRaw = cleanString(input.web);
  const web = normalizeWebsite(webRaw);
  if (webRaw && !web) warn("web", `URL no válida: "${webRaw}"`);

  const socials = resolveSocials(input.facebook, input.instagram);
  if (socials.facebookRaw && !socials.facebookUrl && !socials.instagramUrl)
    warn("facebook", `Enlace de Facebook no reconocido: "${socials.facebookRaw}"`);
  if (socials.instagramRaw && !socials.instagramUrl && !socials.facebookUrl)
    warn("instagram", `Enlace de Instagram no reconocido: "${socials.instagramRaw}"`);

  // --- Diagnóstico ------------------------------------------------------------
  const problemasRaw = cleanString(input.problemas);
  const parsed = parseProblems(problemasRaw);
  const rastreadores = parseTrackers(input.rastreadores);
  const nLegalesNum = toNumber(input.n_legales);
  const nLegales = nLegalesNum == null ? null : Math.max(0, Math.min(32767, Math.round(nLegalesNum)));

  // --- Categoría y tipo -------------------------------------------------------
  const cat = parseCategory(input.categoria);

  const tipoRaw = cleanString(input.tipo_lead)?.toLowerCase().replace(/\s+/g, "_") ?? null;
  let tipo: LeadType;
  if (tipoRaw && (LEAD_TYPES as readonly string[]).includes(tipoRaw)) {
    tipo = tipoRaw as LeadType;
  } else {
    tipo = inferLeadType({ web, facebook: socials.facebookUrl, instagram: socials.instagramUrl, problemas: parsed.tags });
    warn("tipo_lead", tipoRaw ? `Tipo de lead desconocido "${tipoRaw}", inferido como ${tipo}` : `Tipo de lead vacío, inferido como ${tipo}`);
  }

  // --- Clave única ------------------------------------------------------------
  let fuente = cleanString(input.fuente);
  if (!fuente) {
    fuente = syntheticKey(nombre, direccion, postal.postal ?? postal.raw, phone.e164);
    warn("fuente", `Sin ID de fuente; se genera clave ${fuente}`);
  }

  return {
    ok: true,
    issues,
    row: {
      fuente,
      pais,
      provincia,
      region,
      ciudad,
      ciudad_origen: ciudad ? "original" : null,
      direccion,
      postal_raw: postal.raw,
      postal: postal.postal,
      fsa: postal.fsa,
      lat,
      lon,
      nombre,
      categoria_raw: cat.raw,
      categoria_clave: cat.key,
      categoria_valor: cat.value,
      categoria_label: cat.label,
      macro_categoria: cat.macro,
      tipo_lead: tipo,
      web,
      email,
      otros_emails: otrosEmails,
      telefono_raw: phone.raw,
      telefono_e164: phone.e164,
      telefono_ext: phone.extension,
      telefonos_extra: phone.extra,
      facebook_raw: socials.facebookRaw,
      facebook_url: socials.facebookUrl,
      instagram_raw: socials.instagramRaw,
      instagram_url: socials.instagramUrl,
      n_legales: nLegales,
      problemas_raw: problemasRaw,
      problemas: parsed.tags,
      rastreadores,
      rastreadores_sin_aviso: parsed.trackersWithoutNotice,
      tiempo_carga: parsed.loadTimeSec,
      idioma_web: normalizeIdioma(input.idioma_web),
    },
  };
}
