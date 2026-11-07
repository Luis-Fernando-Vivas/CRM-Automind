import { NextResponse } from "next/server";
import { EDITORS, handler, requireUser } from "@/server/auth/guard";
import { bulkActionSchema, runBulkAction } from "@/server/leads/mutations";

export const POST = handler(async (req: Request) => {
  const user = await requireUser(EDITORS);
  const input = bulkActionSchema.parse(await req.json());
  return NextResponse.json(await runBulkAction(input, user));
});
