import { after, NextResponse } from "next/server";
import { z } from "zod";
import { EDITORS, handler, HttpError, requireUser } from "@/server/auth/guard";
import { sql } from "@/server/db/client";
import { computeLeadStats } from "@/server/import/postprocess";
import { leadPatchSchema, patchLead } from "@/server/leads/mutations";
import { getLeadDetail } from "@/server/leads/queries";
import { leadUpdateSchema, updateLeadData } from "@/server/leads/update";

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

/** Edita los datos del negocio (nombre, país, contacto, ubicación…). Solo cambia los campos enviados. */
export const PUT = handler(async (req: Request, ctx: Ctx) => {
  const user = await requireUser(EDITORS);
  const id = idSchema.parse((await ctx.params).id);
  const { stalePaises, ...result } = await updateLeadData(id, leadUpdateSchema.parse(await req.json()), user);
  // Igual que en el alta manual: los agregados se rehacen sin hacer esperar al formulario
  if (stalePaises.length) {
    after(async () => {
      for (const pais of stalePaises) await computeLeadStats(sql, pais).catch((e) => console.error("lead_stats", e));
    });
  }
  return NextResponse.json(result);
});
