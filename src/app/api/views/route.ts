import { NextResponse } from "next/server";
import { z } from "zod";
import { handler, requireUser } from "@/server/auth/guard";
import { sql } from "@/server/db/client";
import { viewStateSchema } from "@/server/views";

const createSchema = z.object({ name: z.string().trim().min(1).max(80), shared: z.boolean().default(false), state: viewStateSchema });

export const GET = handler(async () => {
  const user = await requireUser();
  const views = await sql`
    SELECT v.id, v.name, v.shared, v.state, v.owner_id, u.name AS owner_name, v.updated_at
    FROM saved_views v LEFT JOIN users u ON u.id = v.owner_id
    WHERE v.module = 'leads' AND (v.owner_id = ${user.id} OR v.shared)
    ORDER BY v.shared, v.name`;
  return NextResponse.json(views);
});

export const POST = handler(async (req: Request) => {
  const user = await requireUser();
  const v = createSchema.parse(await req.json());
  const [row] = await sql`
    INSERT INTO saved_views (name, module, owner_id, shared, state)
    VALUES (${v.name}, 'leads', ${user.id}, ${v.shared}, ${JSON.stringify(v.state)}::text::jsonb)
    RETURNING id, name, shared, state, owner_id, updated_at`;
  return NextResponse.json({ ...row, owner_name: user.name }, { status: 201 });
});
