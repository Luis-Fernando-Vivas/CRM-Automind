import { NextResponse } from "next/server";
import { z } from "zod";
import { handler, HttpError, requireUser } from "@/server/auth/guard";
import { sql } from "@/server/db/client";
import { viewStateSchema } from "@/server/views";

type Ctx = { params: Promise<{ id: string }> };
const patchSchema = z.object({ name: z.string().trim().min(1).max(80), shared: z.boolean(), state: viewStateSchema }).partial();

async function ownView(ctx: Ctx, userId: number, isAdmin: boolean) {
  const id = z.coerce.number().int().positive().parse((await ctx.params).id);
  const [v] = await sql<{ owner_id: number }[]>`SELECT owner_id FROM saved_views WHERE id = ${id}`;
  if (!v) throw new HttpError(404, "Vista no encontrada");
  if (v.owner_id !== userId && !isAdmin) throw new HttpError(403, "Solo el autor puede modificar esta vista");
  return id;
}

export const PATCH = handler(async (req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const id = await ownView(ctx, user.id, user.role === "admin");
  const p = patchSchema.parse(await req.json());
  const [row] = await sql`
    UPDATE saved_views SET
      name = coalesce(${p.name ?? null}, name),
      shared = coalesce(${p.shared ?? null}, shared),
      state = coalesce(${p.state ? JSON.stringify(p.state) : null}::text::jsonb, state)
    WHERE id = ${id}
    RETURNING id, name, shared, state, owner_id, updated_at`;
  return NextResponse.json(row);
});

export const DELETE = handler(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const id = await ownView(ctx, user.id, user.role === "admin");
  await sql`DELETE FROM saved_views WHERE id = ${id}`;
  return NextResponse.json({ ok: true });
});
