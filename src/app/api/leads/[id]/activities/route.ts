import { NextResponse } from "next/server";
import { z } from "zod";
import { EDITORS, handler, requireUser } from "@/server/auth/guard";
import { activityInputSchema, addActivity } from "@/server/leads/mutations";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handler(async (req: Request, ctx: Ctx) => {
  const user = await requireUser(EDITORS);
  const id = z.coerce.number().int().positive().parse((await ctx.params).id);
  const input = activityInputSchema.parse(await req.json());
  return NextResponse.json(await addActivity(id, input, user), { status: 201 });
});
