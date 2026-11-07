import { NextResponse } from "next/server";
import { z } from "zod";
import { ADMINS, handler, requireUser } from "@/server/auth/guard";
import { deleteStage, stagePatchSchema, updateStage } from "@/server/board";

type Ctx = { params: Promise<{ id: string }> };
const idSchema = z.coerce.number().int().positive();

export const PATCH = handler(async (req: Request, ctx: Ctx) => {
  await requireUser(ADMINS);
  const id = idSchema.parse((await ctx.params).id);
  return NextResponse.json(await updateStage(id, stagePatchSchema.parse(await req.json())));
});

/** DELETE /api/stages/:id?moveTo=<id> — los leads de la etapa pasan a `moveTo` (o salen del pipeline). */
export const DELETE = handler(async (req: Request, ctx: Ctx) => {
  const user = await requireUser(ADMINS);
  const id = idSchema.parse((await ctx.params).id);
  const raw = new URL(req.url).searchParams.get("moveTo");
  const moveTo = raw ? idSchema.parse(raw) : null;
  return NextResponse.json(await deleteStage(id, moveTo, user));
});
