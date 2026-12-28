import "server-only";
import type postgres from "postgres";
import { z } from "zod";
import type { Scope } from "@/lib/country";
import { selectionSchema } from "@/lib/leads/filters";
import type { SessionUser } from "@/server/auth/session";
import { sql } from "@/server/db/client";
import { HttpError } from "@/server/auth/guard";
import { resolveSelection } from "./queries";

/** Por encima de este tamaño no se guarda instantánea para "Deshacer". */
const UNDO_LIMIT = 20_000;

export const bulkActionSchema = z.object({
  selection: selectionSchema,
  action: z.discriminatedUnion("type", [
    z.object({ type: z.literal("assign"), userId: z.number().int().positive().nullable() }),
    z.object({ type: z.literal("stage"), stageId: z.number().int().positive().nullable() }),
    z.object({ type: z.literal("send_to_board") }),
    z.object({ type: z.literal("tag"), tagId: z.number().int().positive().optional(), newTag: z.string().trim().min(1).max(40).optional() }),
    z.object({ type: z.literal("untag"), tagId: z.number().int().positive() }),
    z.object({ type: z.literal("do_not_contact"), value: z.boolean() }),
  ]),
});
export type BulkAction = z.infer<typeof bulkActionSchema>;

export type UndoPayload =
  | { kind: "restore"; rows: { id: number; stage_id: number | null; assigned_to: number | null; do_not_contact: boolean; stage_changed_at: string | null }[] }
  | { kind: "untag"; tagId: number; ids: number[] }
  | { kind: "retag"; tagId: number; ids: number[] };

const TAG_COLORS = ["#7c5cff", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#ec4899", "#14b8a6", "#8b5cf6"];

export async function runBulkAction(input: BulkAction, user: SessionUser, pais: Scope): Promise<{ affected: number; skipped: number; undo: UndoPayload | null; tag?: { id: number; name: string; color: string } }> {
  const ids = await resolveSelection(input.selection, pais);
  if (!ids.length) return { affected: 0, skipped: 0, undo: null };
  const a = input.action;

  return sql.begin(async (tx) => {
    const snapshot = async () =>
      ids.length <= UNDO_LIMIT
        ? ((await tx`SELECT id, stage_id, assigned_to, do_not_contact, stage_changed_at FROM leads WHERE id = ANY(${ids}::int[])`) as unknown as Extract<UndoPayload, { kind: "restore" }>["rows"])
        : null;

    if (a.type === "assign") {
      const before = await snapshot();
      const res = await tx`UPDATE leads SET assigned_to = ${a.userId} WHERE id = ANY(${ids}::int[]) AND assigned_to IS DISTINCT FROM ${a.userId}`;
      await tx`
        INSERT INTO activities (lead_id, user_id, type, body, meta)
        SELECT id, ${user.id}, 'asignacion', NULL, ${JSON.stringify({ assigned_to: a.userId, bulk: true })}::text::jsonb
        FROM unnest(${ids}::int[]) AS id`;
      return { affected: res.count, skipped: ids.length - res.count, undo: before ? { kind: "restore", rows: before } : null };
    }

    if (a.type === "stage" || a.type === "send_to_board") {
      let stageId = a.type === "stage" ? a.stageId : null;
      if (a.type === "send_to_board") {
        const [first] = await tx<{ id: number }[]>`SELECT id FROM pipeline_stages WHERE kind = 'open' ORDER BY position LIMIT 1`;
        if (!first) throw new HttpError(400, "No hay etapas abiertas en el pipeline");
        stageId = first.id;
      }
      const before = await snapshot();
      // "Enviar al tablero" solo mueve leads que aún no están en el pipeline y no tienen "No contactar"
      const res =
        a.type === "send_to_board"
          ? await tx`
              UPDATE leads SET stage_id = ${stageId}, stage_changed_at = now(), board_position = extract(epoch from now())
              WHERE id = ANY(${ids}::int[]) AND stage_id IS NULL AND NOT do_not_contact
              RETURNING id`
          : await tx`
              UPDATE leads SET stage_id = ${stageId}, stage_changed_at = now()
              WHERE id = ANY(${ids}::int[]) AND stage_id IS DISTINCT FROM ${stageId}
              RETURNING id`;
      const changed = res.map((r) => r.id as number);
      if (changed.length) {
        await tx`
          INSERT INTO activities (lead_id, user_id, type, meta)
          SELECT id, ${user.id}, 'cambio_estado', ${JSON.stringify({ to: stageId, bulk: true })}::text::jsonb
          FROM unnest(${changed}::int[]) AS id`;
      }
      return { affected: changed.length, skipped: ids.length - changed.length, undo: before ? { kind: "restore", rows: before } : null };
    }

    if (a.type === "tag") {
      let tagId = a.tagId;
      let tag: { id: number; name: string; color: string } | undefined;
      if (!tagId && a.newTag) {
        const color = TAG_COLORS[Math.floor(Math.random() * TAG_COLORS.length)]!;
        const [t] = await tx<{ id: number; name: string; color: string }[]>`
          INSERT INTO tags (name, color) VALUES (${a.newTag}, ${color})
          ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id, name, color`;
        tag = t;
        tagId = t?.id;
      }
      if (!tagId) throw new HttpError(400, "Indica una etiqueta");
      const res = await tx`
        INSERT INTO lead_tags (lead_id, tag_id) SELECT id, ${tagId} FROM unnest(${ids}::int[]) AS id
        ON CONFLICT DO NOTHING RETURNING lead_id`;
      const added = res.map((r) => r.lead_id as number);
      return { affected: added.length, skipped: ids.length - added.length, undo: { kind: "untag", tagId, ids: added }, tag };
    }

    if (a.type === "untag") {
      const res = await tx`DELETE FROM lead_tags WHERE tag_id = ${a.tagId} AND lead_id = ANY(${ids}::int[]) RETURNING lead_id`;
      const removed = res.map((r) => r.lead_id as number);
      return { affected: removed.length, skipped: ids.length - removed.length, undo: { kind: "retag", tagId: a.tagId, ids: removed } };
    }

    // do_not_contact
    const before = await snapshot();
    const res = await tx`UPDATE leads SET do_not_contact = ${a.value} WHERE id = ANY(${ids}::int[]) AND do_not_contact <> ${a.value}`;
    return { affected: res.count, skipped: ids.length - res.count, undo: before ? { kind: "restore", rows: before } : null };
  }) as Promise<{ affected: number; skipped: number; undo: UndoPayload | null; tag?: { id: number; name: string; color: string } }>;
}

export const undoSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("restore"),
    rows: z
      .array(
        z.object({
          id: z.number().int(),
          stage_id: z.number().int().nullable(),
          assigned_to: z.number().int().nullable(),
          do_not_contact: z.boolean(),
          stage_changed_at: z.string().nullable(),
        }),
      )
      .max(UNDO_LIMIT),
  }),
  z.object({ kind: z.literal("untag"), tagId: z.number().int(), ids: z.array(z.number().int()).max(200_000) }),
  z.object({ kind: z.literal("retag"), tagId: z.number().int(), ids: z.array(z.number().int()).max(200_000) }),
]);

export async function runUndo(u: z.infer<typeof undoSchema>): Promise<number> {
  if (u.kind === "untag") return (await sql`DELETE FROM lead_tags WHERE tag_id = ${u.tagId} AND lead_id = ANY(${u.ids}::int[])`).count;
  if (u.kind === "retag")
    return (await sql`INSERT INTO lead_tags (lead_id, tag_id) SELECT id, ${u.tagId} FROM unnest(${u.ids}::int[]) id ON CONFLICT DO NOTHING`).count;
  if (!u.rows.length) return 0;
  const res = await sql`
    UPDATE leads l SET stage_id = r.stage_id, assigned_to = r.assigned_to, do_not_contact = r.do_not_contact,
                       stage_changed_at = r.stage_changed_at
    FROM json_to_recordset(${JSON.stringify(u.rows)}::text::json)
         AS r(id int, stage_id int, assigned_to int, do_not_contact boolean, stage_changed_at timestamptz)
    WHERE l.id = r.id`;
  return res.count;
}

// ---- Ficha individual ---------------------------------------------------------

export const leadPatchSchema = z
  .object({
    stage_id: z.number().int().positive().nullable(),
    assigned_to: z.number().int().positive().nullable(),
    priority: z.enum(["baja", "media", "alta", "urgente"]).nullable(),
    next_follow_up_at: z.string().datetime({ offset: true }).nullable(),
    deal_value: z.number().min(0).max(100_000_000).nullable(),
    contact_channel: z.enum(["email", "llamada", "linkedin", "facebook", "instagram", "visita", "otro"]).nullable(),
    consent: z.enum(["desconocido", "implicito", "expreso", "retirado"]),
    do_not_contact: z.boolean(),
    lost_reason: z.string().max(200).nullable(),
    ciudad: z.string().trim().max(120).nullable(),
    tag_ids: z.array(z.number().int().positive()).max(50),
  })
  .partial();

export async function patchLead(id: number, patch: z.infer<typeof leadPatchSchema>, user: SessionUser) {
  return sql.begin(async (tx) => {
    const [prev] = await tx`SELECT stage_id, assigned_to, do_not_contact FROM leads WHERE id = ${id} FOR UPDATE`;
    if (!prev) throw new HttpError(404, "Lead no encontrado");

    const { tag_ids, ...fields } = patch;
    const cols = Object.keys(fields) as (keyof typeof fields)[];
    if (cols.length) {
      const values: Record<string, unknown> = { ...fields };
      if (fields.ciudad !== undefined) values.ciudad_origen = fields.ciudad ? "original" : null;
      if (fields.stage_id !== undefined && fields.stage_id !== prev.stage_id) values.stage_changed_at = new Date().toISOString();
      await tx`UPDATE leads SET ${tx(values as Record<string, postgres.ParameterOrJSON<never>>, Object.keys(values))} WHERE id = ${id}`;
    }
    if (tag_ids) {
      await tx`DELETE FROM lead_tags WHERE lead_id = ${id} AND NOT (tag_id = ANY(${tag_ids}::int[]))`;
      if (tag_ids.length) await tx`INSERT INTO lead_tags (lead_id, tag_id) SELECT ${id}, t FROM unnest(${tag_ids}::int[]) t ON CONFLICT DO NOTHING`;
    }
    if (fields.stage_id !== undefined && fields.stage_id !== prev.stage_id) {
      await tx`INSERT INTO activities (lead_id, user_id, type, meta) VALUES (${id}, ${user.id}, 'cambio_estado', ${JSON.stringify({ from: prev.stage_id, to: fields.stage_id, reason: fields.lost_reason ?? null })}::text::jsonb)`;
    }
    if (fields.assigned_to !== undefined && fields.assigned_to !== prev.assigned_to) {
      await tx`INSERT INTO activities (lead_id, user_id, type, meta) VALUES (${id}, ${user.id}, 'asignacion', ${JSON.stringify({ from: prev.assigned_to, to: fields.assigned_to })}::text::jsonb)`;
    }
    if (fields.do_not_contact !== undefined && fields.do_not_contact !== prev.do_not_contact) {
      await tx`INSERT INTO activities (lead_id, user_id, type, body) VALUES (${id}, ${user.id}, 'sistema', ${fields.do_not_contact ? "Marcado como «No contactar» (CASL)" : "Se retira «No contactar»"})`;
    }
    return { ok: true };
  });
}

const CONTACT_TYPES = ["llamada", "email", "reunion", "visita", "mensaje"] as const;

export const activityInputSchema = z.object({
  type: z.enum(["nota", ...CONTACT_TYPES]),
  outcome: z.string().trim().max(80).nullable().optional(),
  body: z.string().trim().max(5000).nullable().optional(),
  mentions: z.array(z.number().int().positive()).max(20).default([]),
  next_follow_up_at: z.string().datetime({ offset: true }).nullable().optional(),
});

export async function addActivity(leadId: number, input: z.infer<typeof activityInputSchema>, user: SessionUser) {
  return sql.begin(async (tx) => {
    const [lead] = await tx<{ do_not_contact: boolean }[]>`SELECT do_not_contact FROM leads WHERE id = ${leadId}`;
    if (!lead) throw new HttpError(404, "Lead no encontrado");
    const isContact = (CONTACT_TYPES as readonly string[]).includes(input.type);
    if (isContact && lead.do_not_contact) throw new HttpError(409, "Este lead está marcado como «No contactar» (CASL)");
    if (input.type === "nota" && !input.body) throw new HttpError(400, "La nota está vacía");

    const [row] = await tx`
      INSERT INTO activities (lead_id, user_id, type, outcome, body, mentions)
      VALUES (${leadId}, ${user.id}, ${input.type}, ${input.outcome ?? null}, ${input.body ?? null}, ${input.mentions}::int[])
      RETURNING id, created_at`;
    if (isContact) {
      await tx`UPDATE leads SET last_contact_at = now(), contact_channel = ${channelFor(input.type)} WHERE id = ${leadId}`;
    }
    if (input.next_follow_up_at !== undefined) {
      await tx`UPDATE leads SET next_follow_up_at = ${input.next_follow_up_at} WHERE id = ${leadId}`;
    }
    return row;
  });
}

function channelFor(t: string): string {
  if (t === "llamada") return "llamada";
  if (t === "email") return "email";
  if (t === "visita" || t === "reunion") return "visita";
  return "otro";
}
