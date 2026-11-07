import { NextResponse } from "next/server";
import { z } from "zod";
import { ADMINS, handler, HttpError, requireUser } from "@/server/auth/guard";
import { saveMapping, startImport } from "@/server/import/jobs";
import { columnMappingSchema } from "@/server/import/mapping";

export const runtime = "nodejs";

const schema = z.object({
  token: z.string().max(80),
  fileName: z.string().trim().min(1).max(200),
  mapping: columnMappingSchema,
  saveAs: z.string().trim().min(1).max(60).optional(),
});

export const POST = handler(async (req: Request) => {
  const user = await requireUser(ADMINS);
  const body = schema.parse(await req.json());
  if (!body.mapping.columns.nombre) throw new HttpError(400, "Asigna la columna con el nombre del negocio");
  if (!body.mapping.columns.provincia && !body.mapping.columns.region && !body.mapping.constants.provincia) {
    throw new HttpError(400, "Asigna la provincia (columna o valor fijo)");
  }
  if (body.saveAs) await saveMapping(body.saveAs, body.mapping);
  try {
    const runId = await startImport(body.token, body.fileName, body.mapping, user.id);
    return NextResponse.json({ runId }, { status: 202 });
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
