import { NextResponse } from "next/server";
import { z } from "zod";
import { ADMINS, handler, HttpError, requireUser } from "@/server/auth/guard";
import { sql } from "@/server/db/client";
import { getRunStatus } from "@/server/import/jobs";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req: Request, ctx: Ctx) => {
  await requireUser(ADMINS);
  const id = z.coerce.number().int().positive().parse((await ctx.params).id);
  const run = await getRunStatus(id);
  if (!run) throw new HttpError(404, "Importación no encontrada");
  const errors =
    run.status !== "running"
      ? await sql`SELECT level, sheet, row_number, field, message FROM import_errors WHERE run_id = ${id} ORDER BY level, id LIMIT 200`
      : [];
  return NextResponse.json({ ...run, errors });
});
