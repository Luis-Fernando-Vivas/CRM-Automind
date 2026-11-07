import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL no está definida (copia .env.example a .env)");

// Reutiliza la conexión entre recargas en caliente de Next.js en desarrollo.
const globalForDb = globalThis as unknown as { __pg?: postgres.Sql };

export const sql =
  globalForDb.__pg ??
  postgres(url, {
    max: Number(process.env.DATABASE_POOL_SIZE ?? 10),
    idle_timeout: 30,
    prepare: true,
    onnotice: () => {},
  });

if (process.env.NODE_ENV !== "production") globalForDb.__pg = sql;

export const db = drizzle(sql, { schema });
export type Db = typeof db;
