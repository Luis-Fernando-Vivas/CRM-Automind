import { NextResponse } from "next/server";
import { EDITORS, handler, requireUser } from "@/server/auth/guard";
import { getPais } from "@/server/country";
import { createLead, leadCreateSchema } from "@/server/leads/create";

/** Alta manual de un lead en el país activo. */
export const POST = handler(async (req: Request) => {
  const user = await requireUser(EDITORS);
  const input = leadCreateSchema.parse(await req.json());
  return NextResponse.json(await createLead(input, user, await getPais()));
});
