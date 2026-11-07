import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "@/server/db/client";
import { SESSION_COOKIE, sessionCookieOptions, signSession, type Role } from "@/server/auth/session";

const DUMMY_HASH = bcrypt.hashSync("dummy-password", 10);
const bodySchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(200) });

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Introduce un email y contraseña válidos" }, { status: 400 });

  const [user] = await sql<{ id: number; name: string; email: string; role: Role; avatar_color: string; password_hash: string; active: boolean }[]>`
    SELECT id, name, email, role, avatar_color, password_hash, active FROM users WHERE lower(email) = ${parsed.data.email}`;
  // Compara siempre (aunque no exista el usuario) para no filtrar qué emails existen por tiempo de respuesta
  const ok = await bcrypt.compare(parsed.data.password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok || !user.active) return NextResponse.json({ error: "Email o contraseña incorrectos" }, { status: 401 });

  const token = await signSession({ id: user.id, name: user.name, email: user.email, role: user.role, avatarColor: user.avatar_color });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
  return res;
}
