/** Recalcula el lead score de todos los leads con los pesos guardados en Ajustes. */
import "dotenv/config";
import postgres from "postgres";
import { recomputeScores } from "../src/server/import/postprocess";

// Una sola conexión para que el SET aplique a todo: Supabase corta las sentencias largas
// (statement_timeout) y estos post-procesos recorren la tabla entera.
const sql = postgres((process.env.DIRECT_URL || process.env.DATABASE_URL)!, { max: 1, onnotice: () => {} });
await sql`SET statement_timeout = 0`;
const t = performance.now();
const n = await recomputeScores(sql);
console.log(`${n} leads actualizados en ${((performance.now() - t) / 1000).toFixed(1)} s`);
await sql.end();
