import { NextResponse } from "next/server";
import { handler, requireUser } from "@/server/auth/guard";
import { getScope } from "@/server/country";
import { dashboardQuerySchema, getDashboard } from "@/server/dashboard";

export const GET = handler(async (req: Request) => {
  await requireUser();
  const sp = new URL(req.url).searchParams;
  const q = dashboardQuerySchema.parse({ from: sp.get("from"), to: sp.get("to"), userId: sp.get("userId") || null });
  const started = performance.now();
  const data = await getDashboard(q, await getScope());
  return NextResponse.json({ ...data, ms: Math.round(performance.now() - started) });
});
