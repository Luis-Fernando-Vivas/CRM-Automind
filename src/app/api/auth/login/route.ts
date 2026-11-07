import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE, sessionCookieOptions, signSession, type Role } from "@/server/auth/session";

const DUMMY_HASH = bcrypt.hashSync("dummy-password", 10);
const bodySchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(200) });

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Introduce un email y contraseña válidos" }, { status: 400 });

  // La configuración se comprueba antes de tocar la base de datos para dar un mensaje útil
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    console.error("[login] AUTH_SECRET no está definida o tiene menos de 16 caracteres");
    return NextResponse.json({ error: "El servidor no está configurado: falta AUTH_SECRET. Revisa /api/health" }, { status: 500 });
  }
  if (!process.env.DATABASE_URL && !process.env.SUPABASE_DATABASE_URL) {
    console.error("[login] DATABASE_URL no está definida");
    return NextResponse.json({ error: "El servidor no está configurado: falta DATABASE_URL. Revisa /api/health" }, { status: 500 });
  }

  let user: { id: number; name: string; email: string; role: Role; avatar_color: string; password_hash: string; active: boolean } | undefined;
  try {
    // Import diferido: si el cliente de base de datos falla al crearse, se captura aquí
    const { sql } = await import("@/server/db/client");
    [user] = await sql<NonNullable<typeof user>[]>`
      SELECT id, name, email, role, avatar_color, password_hash, active FROM users WHERE lower(email) = ${parsed.data.email}`;
  } catch (err) {
    console.error("[login] Error de base de datos:", err);
    return NextResponse.json({ error: "No se pudo conectar con la base de datos. Revisa /api/health" }, { status: 503 });
  }

  // Compara siempre (aunque no exista el usuario) para no filtrar qué emails existen por tiempo de respuesta
  const ok = await bcrypt.compare(parsed.data.password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok || !user.active) return NextResponse.json({ error: "Email o contraseña incorrectos" }, { status: 401 });

  const token = await signSession({ id: user.id, name: user.name, email: user.email, role: user.role, avatarColor: user.avatar_color });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
  return res;
}
