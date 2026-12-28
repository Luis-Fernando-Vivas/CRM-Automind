import { NextResponse } from "next/server";
import { handler, requireUser } from "@/server/auth/guard";
import { getUsedCountries } from "@/server/leads/queries";

/** Países que ya tienen algún lead. */
export const GET = handler(async () => {
  await requireUser();
  return NextResponse.json(await getUsedCountries());
});
