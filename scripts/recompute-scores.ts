/** Recalcula el lead score de todos los leads con los pesos guardados en Ajustes. */
import "dotenv/config";
import postgres from "postgres";
import { recomputeScores } from "../src/server/import/postprocess";

const sql = postgres((process.env.DIRECT_URL || process.env.DATABASE_URL)!, { max: 1, onnotice: () => {} });
const t = performance.now();
const n = await recomputeScores(sql);
console.log(`${n} leads actualizados en ${((performance.now() - t) / 1000).toFixed(1)} s`);
await sql.end();
