import { NextResponse } from "next/server";
import { handler, requireUser } from "@/server/auth/guard";
import { sql } from "@/server/db/client";

export const GET = handler(async () => {
  await requireUser();
  const users = await sql`SELECT id, name, email, role, avatar_color FROM users WHERE active ORDER BY name`;
  return NextResponse.json(users);
});
