/**
 * Recalcula los datos derivados sobre toda la base, sin reimportar:
 * inferencia de ciudad, duplicados probables y lead score.
 *   npm run db:refresh
 * Útil tras borrar leads a mano o cambiar datos directamente en la base.
 */
import "dotenv/config";
import postgres from "postgres";
import { detectDuplicates, inferCities, recomputeScores } from "../src/server/import/postprocess";

const sql = postgres((process.env.DIRECT_URL || process.env.DATABASE_URL)!, { max: 2, onnotice: () => {} });
const t = performance.now();
const cities = await inferCities(sql);
const dups = await detectDuplicates(sql);
const scores = await recomputeScores(sql);
await sql`ANALYZE leads`;
console.log("Ciudades:", cities);
console.log("Duplicados:", dups);
console.log(`Scores actualizados: ${scores}`);
console.log(`Listo en ${((performance.now() - t) / 1000).toFixed(1)} s`);
await sql.end();
