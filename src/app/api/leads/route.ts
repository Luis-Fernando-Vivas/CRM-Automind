import { after, NextResponse } from "next/server";
import { ALL } from "@/lib/country";
import { EDITORS, handler, HttpError, requireUser } from "@/server/auth/guard";
import { getScope } from "@/server/country";
import { sql } from "@/server/db/client";
import { computeLeadStats } from "@/server/import/postprocess";
import { createLead, leadCreateSchema } from "@/server/leads/create";

/** Alta manual de un lead en el país indicado (por defecto, el activo). */
export const POST = handler(async (req: Request) => {
  const user = await requireUser(EDITORS);
  const input = leadCreateSchema.parse(await req.json());
  const pais = input.pais ?? (await getScope());
  if (pais === ALL) throw new HttpError(400, "Indica el país del lead");
  const result = await createLead(input, user, pais);
  // Los totales y opciones de filtro precalculados (lead_stats) incluyen el lead nuevo.
  // Se recalculan tras responder para no hacer esperar al formulario.
  if (result.created) {
    after(() => computeLeadStats(sql, pais).then(() => undefined).catch((e) => console.error("lead_stats", e)));
  }
  return NextResponse.json(result);
});
