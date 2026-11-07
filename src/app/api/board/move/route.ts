import { NextResponse } from "next/server";
import { EDITORS, handler, requireUser } from "@/server/auth/guard";
import { moveLead, moveSchema } from "@/server/board";

export const POST = handler(async (req: Request) => {
  const user = await requireUser(EDITORS);
  const input = moveSchema.parse(await req.json());
  return NextResponse.json(await moveLead(input, user));
});
