import { NextResponse } from "next/server";
import { scoreWeightsSchema } from "@/lib/scoring";
import { ADMINS, handler, requireUser } from "@/server/auth/guard";
import { sql } from "@/server/db/client";
import { getScoreWeights, recomputeScores } from "@/server/import/postprocess";

export const GET = handler(async () => {
  await requireUser();
  return NextResponse.json(await getScoreWeights(sql));
});

export const PUT = handler(async (req: Request) => {
  await requireUser(ADMINS);
  const weights = scoreWeightsSchema.parse(await req.json());
  await sql`
    INSERT INTO settings (key, value, updated_at) VALUES ('score_weights', ${JSON.stringify(weights)}::text::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  const started = performance.now();
  const updated = await recomputeScores(sql, { weights });
  return NextResponse.json({ updated, ms: Math.round(performance.now() - started) });
});
