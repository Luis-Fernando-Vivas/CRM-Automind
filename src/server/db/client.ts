import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

// Durante `next build` el módulo se evalúa al recolectar datos de las rutas, pero no se
// ejecutan consultas. postgres() no conecta hasta la primera consulta, así que basta con
// una URL de relleno en esa fase; en tiempo de ejecución sí exigimos la variable.
const isBuild = process.env.NEXT_PHASE === "phase-production-build";
/** URL de la base: DATABASE_URL, o SUPABASE_DATABASE_URL como alternativa (mismo valor con otro nombre). */
export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.SUPABASE_DATABASE_URL || undefined;
}
const url = databaseUrl() ?? (isBuild ? "postgres://build:build@localhost:5432/build" : undefined);
if (!url) throw new Error("DATABASE_URL no está definida (copia .env.example a .env)");

// Reutiliza la conexión entre recargas en caliente de Next.js en desarrollo.
const globalForDb = globalThis as unknown as { __pg?: postgres.Sql };

const isTxPooler = /:6543\//.test(url);

export const sql =
  globalForDb.__pg ??
  postgres(url, {
    max: Number(process.env.DATABASE_POOL_SIZE || (isTxPooler ? 5 : 10)),
    idle_timeout: 30,
    connect_timeout: 10,
    // El Transaction pooler de Supabase (puerto 6543) no admite sentencias preparadas:
    // se desactivan solas con ese puerto, o explícitamente con DATABASE_PREPARE=false
    prepare: process.env.DATABASE_PREPARE ? process.env.DATABASE_PREPARE !== "false" : !isTxPooler,
    // Y tampoco tolera el pipelining (enviar una consulta mientras otra sigue en curso por
    // la misma conexión): Supavisor deja la segunda colgada para siempre. Se limita a 1.
    // OJO: NO usar 0. postgres.js solo asigna la conexión de sql.begin() cuando
    // `sent.length < max_pipeline`; con 0 eso nunca se cumple y TODA transacción falla
    // con un TypeError (las escrituras devolvían "Error interno").
    ...(isTxPooler ? { max_pipeline: 1 } : {}),
    onnotice: () => {},
  });

if (process.env.NODE_ENV !== "production") globalForDb.__pg = sql;

export const db = drizzle(sql, { schema });
export type Db = typeof db;
