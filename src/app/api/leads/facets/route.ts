import { NextResponse } from "next/server";
import { handler, requireUser } from "@/server/auth/guard";
import { getScope } from "@/server/country";
import { getFacets } from "@/server/leads/queries";

export const GET = handler(async () => {
  await requireUser();
  return NextResponse.json(await getFacets(await getScope()));
});
