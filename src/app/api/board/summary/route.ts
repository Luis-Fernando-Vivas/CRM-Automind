import { NextResponse } from "next/server";
import { handler, requireUser } from "@/server/auth/guard";
import { getBoardSummary } from "@/server/board";
import { getPais } from "@/server/country";

export const GET = handler(async () => {
  const user = await requireUser();
  return NextResponse.json(await getBoardSummary(user, await getPais()));
});
