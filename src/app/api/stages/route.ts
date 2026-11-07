import { NextResponse } from "next/server";
import { ADMINS, handler, requireUser } from "@/server/auth/guard";
import { createStage, reorderStages, stageCreateSchema, stageOrderSchema } from "@/server/board";
import { sql } from "@/server/db/client";

export const GET = handler(async () => {
  await requireUser();
  return NextResponse.json(await sql`SELECT id, name, color, position, kind FROM pipeline_stages ORDER BY position, id`);
});

export const POST = handler(async (req: Request) => {
  await requireUser(ADMINS);
  return NextResponse.json(await createStage(stageCreateSchema.parse(await req.json())), { status: 201 });
});

/** Reordenar: PUT { ids: [...] } */
export const PUT = handler(async (req: Request) => {
  await requireUser(ADMINS);
  const { ids } = stageOrderSchema.parse(await req.json());
  await reorderStages(ids);
  return NextResponse.json({ ok: true });
});
