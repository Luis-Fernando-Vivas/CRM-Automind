import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Pais } from "@/lib/country";
import { buildScoreSql, LEAD_TYPES } from "@/lib/scoring";
import { HttpError } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { sql } from "@/server/db/client";
import { getScoreWeights } from "@/server/import/postprocess";
import { LEAD_ROW_COLUMNS, transformRow } from "@/server/import/transform";

const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

export const leadCreateSchema = z.object({
  nombre: z.string().trim().min(1, "El nombre es obligatorio").max(200),
  provincia: z.string().trim().min(1, "Indica la provincia o el departamento").max(5),
  ciudad: opt(120),
  direccion: opt(300),
  postal: opt(20),
  categoria: opt(120),
  tipo_lead: z.enum(LEAD_TYPES).optional(),
  web: opt(500),
  email: opt(200),
  telefono: opt(60),
  facebook: opt(500),
  instagram: opt(500),
  nota: opt(5000),
  assign_to_me: z.boolean().default(false),
  send_to_board: z.boolean().default(false),
  /** Crear aunque existan leads parecidos (mismo email, teléfono o nombre). */
  allow_duplicate: z.boolean().default(false),
});
export type LeadCreateInput = z.infer<typeof leadCreateSchema>;

export interface DuplicateCandidate {
  id: number;
  nombre: string;
  ciudad: string | null;
  provincia: string;
  reason: "email" | "telefono" | "nombre";
}

export type CreateLeadResult =
  | { created: true; id: number; warnings: string[] }
  | { created: false; duplicates: DuplicateCandidate[] };

/**
 * Alta manual de un lead. Pasa por la misma normalización que el importador
 * (teléfono E.164, web, redes, categoría, tipo inferido) y calcula el score al momento.
 * La clave `fuente` es `manual:<uuid>`, así una reimportación nunca lo pisa.
 */
export async function createLead(input: LeadCreateInput, user: SessionUser, pais: Pais): Promise<CreateLeadResult> {
  const result = transformRow({
    nombre: input.nombre,
    // Prefijo "CO-" para que el código resuelva siempre al país activo
    provincia: pais === "CO" ? `CO-${input.provincia}` : input.provincia,
    ciudad: input.ciudad,
    direccion: input.direccion,
    postal: input.postal,
    categoria: input.categoria,
    tipo_lead: input.tipo_lead,
    web: input.web,
    email: input.email,
    telefono: input.telefono,
    facebook: input.facebook,
    instagram: input.instagram,
    fuente: `manual:${randomUUID()}`,
  });
  if (!result.ok) throw new HttpError(400, result.issues.find((i) => i.level === "error")?.message ?? "Datos no válidos");
  const row = result.row;
  if (row.pais !== pais) throw new HttpError(400, "La región no pertenece al país activo");

  // El tipo inferido no es un aviso para el usuario: es el comportamiento esperado del alta manual
  const warnings = result.issues.filter((i) => i.level === "warning" && i.field !== "tipo_lead" && i.field !== "fuente").map((i) => i.message);

  if (!input.allow_duplicate) {
    const duplicates = await sql<DuplicateCandidate[]>`
      SELECT id, nombre, ciudad, provincia,
             CASE WHEN ${row.email}::text IS NOT NULL AND email = ${row.email} THEN 'email'
                  WHEN ${row.telefono_e164}::text IS NOT NULL AND telefono_e164 = ${row.telefono_e164} THEN 'telefono'
                  ELSE 'nombre' END AS reason
      FROM leads
      WHERE pais = ${pais}
        AND ((${row.email}::text IS NOT NULL AND email = ${row.email})
          OR (${row.telefono_e164}::text IS NOT NULL AND telefono_e164 = ${row.telefono_e164})
          OR (lower(nombre) = lower(${row.nombre}) AND provincia = ${row.provincia}))
      ORDER BY id LIMIT 5`;
    if (duplicates.length) return { created: false, duplicates };
  }

  const weights = await getScoreWeights(sql);
  const scoreExpr = buildScoreSql(weights); // solo contiene números validados

  const id = await sql.begin(async (tx) => {
    let stageId: number | null = null;
    if (input.send_to_board) {
      const [first] = await tx<{ id: number }[]>`SELECT id FROM pipeline_stages WHERE kind = 'open' ORDER BY position LIMIT 1`;
      if (!first) throw new HttpError(400, "No hay etapas abiertas en el pipeline");
      stageId = first.id;
    }
    const cols = LEAD_ROW_COLUMNS.join(", ");
    const [inserted] = await tx.unsafe<{ id: number }[]>(
      `INSERT INTO leads (${cols}, assigned_to, stage_id, stage_changed_at, board_position)
       SELECT ${cols}, $2::int, $3::int,
              CASE WHEN $3::int IS NULL THEN NULL ELSE now() END,
              CASE WHEN $3::int IS NULL THEN NULL ELSE extract(epoch from now()) END
       FROM json_populate_record(NULL::leads, $1::text::json)
       RETURNING id`,
      [JSON.stringify(row), input.assign_to_me ? user.id : null, stageId],
    );
    if (!inserted) throw new Error("No se pudo crear el lead");
    await tx.unsafe(`UPDATE leads SET score = ${scoreExpr} WHERE id = $1`, [inserted.id]);
    await tx`INSERT INTO activities (lead_id, user_id, type, body) VALUES (${inserted.id}, ${user.id}, 'sistema', 'Lead creado manualmente')`;
    if (input.nota) await tx`INSERT INTO activities (lead_id, user_id, type, body) VALUES (${inserted.id}, ${user.id}, 'nota', ${input.nota})`;
    return inserted.id;
  });

  return { created: true, id, warnings };
}
