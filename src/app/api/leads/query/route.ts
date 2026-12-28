import { NextResponse } from "next/server";
import { leadsQuerySchema } from "@/lib/leads/filters";
import { handler, requireUser } from "@/server/auth/guard";
import { getScope } from "@/server/country";
import { listLeads } from "@/server/leads/queries";

export const POST = handler(async (req: Request) => {
  await requireUser();
  const q = leadsQuerySchema.parse(await req.json());
  return NextResponse.json(await listLeads(q, await getScope()));
});
