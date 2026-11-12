/**
 * Recalcula los datos derivados sobre toda la base, sin reimportar:
 * inferencia de ciudad, duplicados probables, lead score y agregados por país (lead_stats).
 *   npm run db:refresh
 * Útil tras borrar leads a mano o cambiar datos directamente en la base.
 */
import "dotenv/config";
import postgres from "postgres";
import { detectDuplicates, inferCities, recomputeScores, refreshLeadStats } from "../src/server/import/postprocess";

// Una sola conexión para que el SET aplique a todo: Supabase corta las sentencias largas
// (statement_timeout) y estos post-procesos recorren la tabla entera.
const sql = postgres((process.env.DIRECT_URL || process.env.DATABASE_URL)!, { max: 1, onnotice: () => {} });
await sql`SET statement_timeout = 0`;
const t = performance.now();
const cities = await inferCities(sql);
const dups = await detectDuplicates(sql);
const scores = await recomputeScores(sql);
await refreshLeadStats(sql);
// VACUUM además de ANALYZE: tras actualizar miles de filas, deja al día el mapa de visibilidad
// para que los recuentos por índice no tengan que visitar la tabla.
await sql`VACUUM (ANALYZE) leads`;
console.log("Ciudades:", cities);
console.log("Duplicados:", dups);
console.log(`Scores actualizados: ${scores}`);
console.log(`Listo en ${((performance.now() - t) / 1000).toFixed(1)} s`);
await sql.end();
