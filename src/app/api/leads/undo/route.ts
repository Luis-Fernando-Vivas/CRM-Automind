import { NextResponse } from "next/server";
import { EDITORS, handler, requireUser } from "@/server/auth/guard";
import { runUndo, undoSchema } from "@/server/leads/mutations";

export const POST = handler(async (req: Request) => {
  await requireUser(EDITORS);
  const input = undoSchema.parse(await req.json());
  return NextResponse.json({ restored: await runUndo(input) });
});
