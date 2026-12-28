import "server-only";
import { z } from "zod";
import { type Pais, type Scope, scopeMeta } from "@/lib/country";
import { HttpError } from "@/server/auth/guard";
import type { SessionUser } from "@/server/auth/session";
import { sql } from "@/server/db/client";
import { inScope } from "@/server/leads/where";

export interface BoardStage {
  id: number;
  name: string;
  color: string;
  position: number;
  kind: "open" | "won" | "lost";
}

export interface BoardLead {
  id: number;
  nombre: string;
  pais: Pais;
  ciudad: string | null;
  provincia: string;
  categoria_label: string;
  score: number;
  stage_id: number;
  board_position: number | null;
  assigned_to: number | null;
  last_contact_at: string | null;
  next_follow_up_at: string | null;
  priority: "baja" | "media" | "alta" | "urgente" | null;
  deal_value: string | null;
  contact_channel: string | null;
  lost_reason: string | null;
  do_not_contact: boolean;
  email: string | null;
  telefono_e164: string | null;
  stage_changed_at: string | null;
}

export const boardQuerySchema = z.object({
  assigned: z.enum(["all", "me", "none"]).default("all"),
  q: z.string().max(100).default(""),
});

/** Leads en el pipeline (stage_id no nulo). Volumen acotado: solo lo que el equipo ha enviado al tablero. */
export async function getBoard(input: z.infer<typeof boardQuerySchema>, user: SessionUser, pais: Scope) {
  const terms = input.q
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4);
  const assignedFilter =
    input.assigned === "me" ? sql`AND l.assigned_to = ${user.id}` : input.assigned === "none" ? sql`AND l.assigned_to IS NULL` : sql``;
  const searchFilter = terms.reduce((acc, t) => sql`${acc} AND l.search_text LIKE ${`%${t.replace(/[\\%_]/g, (m) => `\\${m}`)}%`}`, sql``);

  const [stages, leads] = await Promise.all([
    sql<BoardStage[]>`SELECT id, name, color, position, kind FROM pipeline_stages ORDER BY position, id`,
    sql<BoardLead[]>`
      SELECT l.id, l.nombre, l.pais, l.ciudad, l.provincia, l.categoria_label, l.score, l.stage_id, l.board_position, l.assigned_to,
             l.last_contact_at, l.next_follow_up_at, l.priority, l.deal_value, l.contact_channel, l.lost_reason,
             l.do_not_contact, l.email, l.telefono_e164, l.stage_changed_at
      FROM leads l
      WHERE l.stage_id IS NOT NULL AND ${inScope(sql, pais)} ${assignedFilter} ${searchFilter}
      ORDER BY l.board_position ASC NULLS LAST, l.stage_changed_at DESC NULLS LAST, l.id
      LIMIT 5000`,
  ]);
  return { stages, leads };
}

/** Contadores para la barra lateral y la bandeja "Hoy" (en la zona horaria de referencia del país). */
export async function getBoardSummary(user: SessionUser, pais: Scope) {
  const tz = scopeMeta(pais).tz;
  const [row] = await sql<{ overdue: number; today: number; mine_overdue: number; mine_today: number; total: number }[]>`
    WITH bounds AS (
      SELECT (date_trunc('day', now() AT TIME ZONE ${tz}) AT TIME ZONE ${tz}) AS start_today
    )
    SELECT
      count(*) FILTER (WHERE l.next_follow_up_at < b.start_today)::int AS overdue,
      count(*) FILTER (WHERE l.next_follow_up_at >= b.start_today AND l.next_follow_up_at < b.start_today + interval '1 day')::int AS today,
      count(*) FILTER (WHERE l.assigned_to = ${user.id} AND l.next_follow_up_at < b.start_today)::int AS mine_overdue,
      count(*) FILTER (WHERE l.assigned_to = ${user.id} AND l.next_follow_up_at >= b.start_today AND l.next_follow_up_at < b.start_today + interval '1 day')::int AS mine_today,
      count(*)::int AS total
    FROM leads l
    JOIN pipeline_stages s ON s.id = l.stage_id AND s.kind = 'open'
    CROSS JOIN bounds b
    WHERE NOT l.do_not_contact AND ${inScope(sql, pais)}`;
  return row ?? { overdue: 0, today: 0, mine_overdue: 0, mine_today: 0, total: 0 };
}

export const moveSchema = z.object({
  leadId: z.number().int().positive(),
  stageId: z.number().int().positive(),
  /** Vecinos tras soltar la tarjeta (para calcular la posición fraccional). */
  beforeId: z.number().int().positive().nullable().default(null),
  afterId: z.number().int().positive().nullable().default(null),
  lostReason: z.string().trim().max(200).nullable().optional(),
});

export async function moveLead(input: z.infer<typeof moveSchema>, user: SessionUser) {
  return sql.begin(async (tx) => {
    const [lead] = await tx<{ stage_id: number | null; board_position: number | null }[]>`
      SELECT stage_id, board_position FROM leads WHERE id = ${input.leadId} FOR UPDATE`;
    if (!lead) throw new HttpError(404, "Lead no encontrado");
    const [stage] = await tx<{ kind: string; name: string }[]>`SELECT kind, name FROM pipeline_stages WHERE id = ${input.stageId}`;
    if (!stage) throw new HttpError(404, "Etapa no encontrada");
    if (stage.kind === "lost" && lead.stage_id !== input.stageId && !input.lostReason) {
      throw new HttpError(422, "Indica el motivo de la pérdida");
    }

    const ids = [input.beforeId, input.afterId].filter((x): x is number => x != null);
    const neighbors = ids.length
      ? await tx<{ id: number; board_position: number | null }[]>`SELECT id, board_position FROM leads WHERE id = ANY(${ids}::int[])`
      : [];
    const before = neighbors.find((n) => n.id === input.beforeId)?.board_position ?? null;
    const after = neighbors.find((n) => n.id === input.afterId)?.board_position ?? null;
    let position: number;
    if (before != null && after != null) position = (before + after) / 2;
    else if (before != null) position = before + 1024;
    else if (after != null) position = after - 1024;
    else position = Date.now() / 1000;

    const stageChanged = lead.stage_id !== input.stageId;
    await tx`
      UPDATE leads SET
        stage_id = ${input.stageId},
        board_position = ${position},
        stage_changed_at = CASE WHEN ${stageChanged} THEN now() ELSE stage_changed_at END,
        lost_reason = CASE WHEN ${stage.kind === "lost"} THEN coalesce(${input.lostReason ?? null}, lost_reason) ELSE NULL END
      WHERE id = ${input.leadId}`;
    if (stageChanged) {
      await tx`
        INSERT INTO activities (lead_id, user_id, type, meta)
        VALUES (${input.leadId}, ${user.id}, 'cambio_estado', ${JSON.stringify({ from: lead.stage_id, to: input.stageId, reason: input.lostReason ?? null })}::text::jsonb)`;
    }
    return { position, previous: { stageId: lead.stage_id, position: lead.board_position } };
  });
}

// ---------------------------- Etapas ----------------------------

const hex = z.string().regex(/^#[0-9a-f]{6}$/i, "Color no válido");
export const stageCreateSchema = z.object({ name: z.string().trim().min(1).max(40), color: hex, kind: z.enum(["open", "won", "lost"]).default("open") });
export const stagePatchSchema = stageCreateSchema.partial();
export const stageOrderSchema = z.object({ ids: z.array(z.number().int().positive()).min(1).max(40) });

export async function createStage(input: z.infer<typeof stageCreateSchema>) {
  const [row] = await sql<BoardStage[]>`
    INSERT INTO pipeline_stages (name, color, kind, position)
    VALUES (${input.name}, ${input.color}, ${input.kind}, (SELECT coalesce(max(position), -1) + 1 FROM pipeline_stages))
    RETURNING id, name, color, position, kind`;
  return row;
}

export async function updateStage(id: number, input: z.infer<typeof stagePatchSchema>) {
  const [row] = await sql<BoardStage[]>`
    UPDATE pipeline_stages SET
      name = coalesce(${input.name ?? null}, name),
      color = coalesce(${input.color ?? null}, color),
      kind = coalesce(${input.kind ?? null}::stage_kind, kind)
    WHERE id = ${id}
    RETURNING id, name, color, position, kind`;
  if (!row) throw new HttpError(404, "Etapa no encontrada");
  return row;
}

export async function reorderStages(ids: number[]) {
  await sql.begin(async (tx) => {
    for (const [i, id] of ids.entries()) await tx`UPDATE pipeline_stages SET position = ${i} WHERE id = ${id}`;
  });
}

/** Elimina una etapa moviendo sus leads a otra (o fuera del pipeline si no se indica destino). */
export async function deleteStage(id: number, moveTo: number | null, user: SessionUser) {
  return sql.begin(async (tx) => {
    const [{ n } = { n: 0 }] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM pipeline_stages`;
    if (n <= 1) throw new HttpError(400, "El pipeline necesita al menos una etapa");
    if (moveTo === id) throw new HttpError(400, "Elige otra etapa de destino");
    const moved = await tx`
      UPDATE leads SET stage_id = ${moveTo}, stage_changed_at = now() WHERE stage_id = ${id} RETURNING id`;
    if (moved.length) {
      await tx`
        INSERT INTO activities (lead_id, user_id, type, meta)
        SELECT id, ${user.id}, 'cambio_estado', ${JSON.stringify({ from: id, to: moveTo, reason: "Etapa eliminada" })}::text::jsonb
        FROM unnest(${moved.map((r) => r.id as number)}::int[]) AS id`;
    }
    await tx`DELETE FROM pipeline_stages WHERE id = ${id}`;
    return { moved: moved.length };
  });
}
