import "server-only";
import { z } from "zod";
import { COUNTRIES, type Pais } from "@/lib/country";
import { parseFacebook, parseInstagram } from "@/lib/parsers/social";
import { buildScoreSql, LEAD_TYPES } from "@/lib/scoring";
import { HttpError } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { sql } from "@/server/db/client";
import { getScoreWeights } from "@/server/import/postprocess";
import { type LeadRow, transformRow } from "@/server/import/transform";

/** Ausente = no se toca; cadena vacía o null = se borra el valor. */
const text = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => (v === undefined ? undefined : v || null));

export const leadUpdateSchema = z.object({
  pais: z.enum(COUNTRIES as [Pais, ...Pais[]]).optional(),
  provincia: text(80),
  nombre: z.string().trim().min(1, "El nombre es obligatorio").max(200).optional(),
  ciudad: text(120),
  direccion: text(300),
  postal: text(20),
  categoria: text(120),
  /** null = volver a deducirlo de la web y las redes */
  tipo_lead: z.enum(LEAD_TYPES).nullable().optional(),
  web: text(500),
  email: text(200),
  telefono: text(200),
  facebook: text(500),
  instagram: text(500),
});
export type LeadUpdateInput = z.infer<typeof leadUpdateSchema>;
type Field = keyof LeadUpdateInput;

/** Columnas que dependen de cada campo del formulario; la primera es la que se muestra en el historial. */
const FIELDS: Record<Field, { label: string; columns: (keyof LeadRow)[] }> = {
  pais: { label: "País", columns: ["pais", "provincia", "region", "telefono_raw", "telefono_e164", "telefono_ext", "telefonos_extra", "postal_raw", "postal", "fsa", "lat", "lon"] },
  provincia: { label: "Región", columns: ["region", "provincia", "pais"] },
  nombre: { label: "Nombre", columns: ["nombre"] },
  ciudad: { label: "Ciudad", columns: ["ciudad", "ciudad_origen"] },
  direccion: { label: "Dirección", columns: ["direccion"] },
  postal: { label: "Código postal", columns: ["postal", "postal_raw", "fsa"] },
  categoria: { label: "Categoría", columns: ["categoria_label", "categoria_raw", "categoria_clave", "categoria_valor", "macro_categoria"] },
  tipo_lead: { label: "Tipo de lead", columns: ["tipo_lead"] },
  web: { label: "Web", columns: ["web"] },
  email: { label: "Email", columns: ["email"] },
  telefono: { label: "Teléfono", columns: ["telefono_e164", "telefono_raw", "telefono_ext", "telefonos_extra"] },
  facebook: { label: "Facebook", columns: ["facebook_url", "facebook_raw"] },
  instagram: { label: "Instagram", columns: ["instagram_url", "instagram_raw"] },
};

/** Si cambia alguna de estas columnas hay que rehacer los agregados de lead_stats. */
const STATS_COLUMNS = new Set<string>(["pais", "provincia", "ciudad", "categoria_valor", "macro_categoria", "tipo_lead", "email", "telefono_e164"]);

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export interface UpdateLeadResult {
  changed: number;
  pais: Pais;
  warnings: string[];
  /** Países cuyos agregados han quedado desactualizados. */
  stalePaises: Pais[];
}

/**
 * Edición manual de los datos de un lead. Usa la misma normalización que el importador, solo
 * escribe las columnas de los campos enviados y las marca en `manual_fields` para que una
 * reimportación no las pise. A diferencia de la importación, un valor no válido se rechaza.
 */
export async function updateLeadData(id: number, input: LeadUpdateInput, user: SessionUser): Promise<UpdateLeadResult> {
  const sent = (Object.keys(FIELDS) as Field[]).filter((k) => input[k] !== undefined);
  const scoreExpr = buildScoreSql(await getScoreWeights(sql)); // solo contiene números validados

  return sql.begin(async (tx) => {
    const [cur] = await tx<LeadRow[]>`SELECT * FROM leads WHERE id = ${id} FOR UPDATE`;
    if (!cur) throw new HttpError(404, "Lead no encontrado");

    const pick = <T,>(v: T | undefined, current: T) => (v === undefined ? current : v);
    const pais = input.pais ?? cur.pais;
    const moved = pais !== cur.pais;
    const result = transformRow({
      fuente: cur.fuente,
      nombre: pick(input.nombre, cur.nombre),
      pais,
      // La región anterior no vale en otro país
      provincia: pick(input.provincia, moved ? null : cur.provincia),
      region: input.provincia === undefined && !moved ? cur.region : null,
      ciudad: pick(input.ciudad, cur.ciudad),
      direccion: pick(input.direccion, cur.direccion),
      postal: pick(input.postal, cur.postal_raw),
      categoria: pick(input.categoria, cur.categoria_raw),
      tipo_lead: pick(input.tipo_lead, cur.tipo_lead),
      web: pick(input.web, cur.web),
      email: pick(input.email, cur.email),
      telefono: pick(input.telefono, cur.telefono_raw),
      facebook: pick(input.facebook, cur.facebook_raw ?? cur.facebook_url),
      instagram: pick(input.instagram, cur.instagram_raw ?? cur.instagram_url),
      problemas: cur.problemas_raw,
      lat: cur.lat,
      lon: cur.lon,
    });
    if (!result.ok) throw new HttpError(400, result.issues.find((i) => i.level === "error")?.message ?? "Datos no válidos");
    const row = result.row;

    // Un valor nuevo que no se puede normalizar se rechaza en vez de borrar el anterior
    if (input.email && !row.email) throw new HttpError(400, `Email no válido: "${input.email}"`);
    if (input.telefono && !row.telefono_e164) throw new HttpError(400, `Teléfono no válido: "${input.telefono}"`);
    if (input.web && !row.web) throw new HttpError(400, `Web no válida: "${input.web}"`);
    if (input.facebook && !parseFacebook(input.facebook).url) throw new HttpError(400, `Facebook no válido: "${input.facebook}"`);
    if (input.instagram && !parseInstagram(input.instagram).url) throw new HttpError(400, `Instagram no válido: "${input.instagram}"`);

    const columns = new Set(sent.flatMap((f) => FIELDS[f].columns));
    // Un enlace pegado en el campo de la otra red se recoloca, igual que al importar
    if (input.facebook !== undefined || input.instagram !== undefined) columns.add("facebook_url").add("instagram_url");
    const changed = [...columns].filter((c) => !same(row[c], cur[c]));
    if (!changed.length) return { changed: 0, pais, warnings: [], stalePaises: [] };

    const cols = changed.join(", "); // nombres de la lista blanca FIELDS
    await tx.unsafe(
      `UPDATE leads l SET (${cols}) = (SELECT ${cols} FROM json_populate_record(NULL::leads, $1::text::json)),
              manual_fields = ARRAY(SELECT unnest(l.manual_fields) UNION SELECT json_array_elements_text($2::text::json))
       WHERE l.id = $3`,
      [JSON.stringify(row), JSON.stringify(changed), id],
    );
    await tx.unsafe(`UPDATE leads SET score = ${scoreExpr} WHERE id = $1`, [id]);

    const history = (Object.keys(FIELDS) as Field[])
      .map((f) => ({ label: FIELDS[f].label, col: FIELDS[f].columns[0]! }))
      .filter(({ col }) => changed.includes(col))
      .map(({ label, col }) => `${label}: ${cur[col] ?? "—"} → ${row[col] ?? "—"}`);
    await tx`INSERT INTO activities (lead_id, user_id, type, body)
             VALUES (${id}, ${user.id}, 'sistema', ${`Datos editados${history.length ? ` · ${history.join(" · ")}` : ""}`})`;

    const fields = new Set<string>(moved ? [...sent, "telefono", "postal", "lat"] : sent);
    return {
      changed: changed.length,
      pais,
      warnings: result.issues.filter((i) => i.level === "warning" && i.field && i.field !== "tipo_lead" && fields.has(i.field)).map((i) => i.message),
      stalePaises: changed.some((c) => STATS_COLUMNS.has(c)) ? [...new Set([cur.pais, pais])] : [],
    };
  }) as Promise<UpdateLeadResult>;
}
