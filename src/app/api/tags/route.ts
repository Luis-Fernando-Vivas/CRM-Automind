import { NextResponse } from "next/server";
import { z } from "zod";
import { EDITORS, handler, requireUser } from "@/server/auth/guard";
import { sql } from "@/server/db/client";

export const GET = handler(async () => {
  await requireUser();
  return NextResponse.json(await sql`SELECT id, name, color FROM tags ORDER BY name`);
});

const tagSchema = z.object({ name: z.string().trim().min(1).max(40), color: z.string().regex(/^#[0-9a-f]{6}$/i).default("#7c5cff") });

export const POST = handler(async (req: Request) => {
  await requireUser(EDITORS);
  const t = tagSchema.parse(await req.json());
  const [row] = await sql`
    INSERT INTO tags (name, color) VALUES (${t.name}, ${t.color})
    ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id, name, color`;
  return NextResponse.json(row, { status: 201 });
});
