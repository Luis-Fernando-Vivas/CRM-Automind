import { NextResponse } from "next/server";
import { handler, requireUser } from "@/server/auth/guard";
import { boardQuerySchema, getBoard } from "@/server/board";
import { getScope } from "@/server/country";

export const GET = handler(async (req: Request) => {
  const user = await requireUser();
  const sp = new URL(req.url).searchParams;
  const input = boardQuerySchema.parse({ assigned: sp.get("assigned") ?? undefined, q: sp.get("q") ?? undefined });
  return NextResponse.json(await getBoard(input, user, await getScope()));
});
