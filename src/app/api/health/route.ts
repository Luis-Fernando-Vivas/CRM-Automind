import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Diagnóstico de configuración para el despliegue. Público a propósito (sirve cuando
 * el login falla), así que solo devuelve sí/no y mensajes genéricos: nunca valores,
 * URLs ni contraseñas.
 */
export async function GET() {
  const url = process.env.DATABASE_URL || process.env.SUPABASE_DATABASE_URL;
  const via = process.env.DATABASE_URL ? "" : " vía SUPABASE_DATABASE_URL";
  const secret = process.env.AUTH_SECRET;
  const checks: Record<string, { ok: boolean; detalle: string }> = {
    AUTH_SECRET: secret && secret.length >= 16 ? { ok: true, detalle: "definida" } : { ok: false, detalle: secret ? "demasiado corta (mínimo 16 caracteres)" : "no definida" },
    DATABASE_URL: url ? { ok: true, detalle: /:6543\//.test(url) ? "definida (pooler de transacciones)" : "definida" } : { ok: false, detalle: "no definida" },
  };

  if (url) {
    try {
      const { sql } = await import("@/server/db/client");
      const [row] = await sql<{ users: string | null; leads: number }[]>`
        SELECT to_regclass('public.users')::text AS users,
               CASE WHEN to_regclass('public.leads') IS NULL THEN -1 ELSE (SELECT count(*)::int FROM leads) END AS leads`;
      if (!row?.users) checks.base_de_datos = { ok: false, detalle: "conecta, pero no existen las tablas: ejecuta supabase/schema.sql" };
      else {
        const [{ n } = { n: 0 }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM users WHERE active`;
        checks.base_de_datos = { ok: true, detalle: "conexión correcta" };
        checks.usuarios = n > 0 ? { ok: true, detalle: `${n} activos` } : { ok: false, detalle: "no hay usuarios activos" };
        checks.leads = { ok: (row.leads ?? 0) > 0, detalle: `${row.leads} leads` };
      }
    } catch (err) {
      const code = (err as { code?: string }).code;
      checks.base_de_datos = {
        ok: false,
        detalle:
          code === "28P01" ? "usuario o contraseña de la base incorrectos" :
          code === "ENOTFOUND" ? "no se encuentra el servidor (revisa el host de la URL)" :
          code === "ECONNREFUSED" || code === "CONNECT_TIMEOUT" ? "el servidor no responde (¿apunta a localhost?)" :
          `no se pudo conectar${code ? ` (${code})` : ""}`,
      };
    }
  }

  const ok = Object.values(checks).every((c) => c.ok);
  return NextResponse.json({ ok, checks }, { status: ok ? 200 : 503 });
}
