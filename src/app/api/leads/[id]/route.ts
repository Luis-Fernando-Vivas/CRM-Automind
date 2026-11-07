import { NextResponse } from "next/server";
import { z } from "zod";
import { EDITORS, handler, HttpError, requireUser } from "@/server/auth/guard";
import { leadPatchSchema, patchLead } from "@/server/leads/mutations";
import { getLeadDetail } from "@/server/leads/queries";

const idSchema = z.coerce.number().int().positive();
type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req: Request, ctx: Ctx) => {
  await requireUser();
  const id = idSchema.parse((await ctx.params).id);
  const detail = await getLeadDetail(id);
  if (!detail) throw new HttpError(404, "Lead no encontrado");
  return NextResponse.json(detail);
});

export const PATCH = handler(async (req: Request, ctx: Ctx) => {
  const user = await requireUser(EDITORS);
  const id = idSchema.parse((await ctx.params).id);
  const patch = leadPatchSchema.parse(await req.json());
  return NextResponse.json(await patchLead(id, patch, user));
});
