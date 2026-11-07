/**
 * Sesión firmada (JWT HS256) en cookie httpOnly. Compatible con el runtime Edge (middleware).
 */
import { jwtVerify, SignJWT } from "jose";

export const SESSION_COOKIE = "am_session";
const MAX_AGE_SEC = 60 * 60 * 24 * 14; // 14 días

export type Role = "admin" | "vendedor" | "lectura";

export interface SessionUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  avatarColor: string;
}

function secret(): Uint8Array {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET no definida o demasiado corta (mínimo 16 caracteres)");
  return new TextEncoder().encode(s);
}

export async function signSession(user: SessionUser): Promise<string> {
  return new SignJWT({ name: user.name, email: user.email, role: user.role, color: user.avatarColor })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SEC}s`)
    .sign(secret());
}

export async function verifySession(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    const role = payload.role as Role;
    if (!payload.sub || !["admin", "vendedor", "lectura"].includes(role)) return null;
    return {
      id: Number(payload.sub),
      name: String(payload.name ?? ""),
      email: String(payload.email ?? ""),
      role,
      avatarColor: String(payload.color ?? "#7c5cff"),
    };
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: MAX_AGE_SEC,
};

export const canEdit = (r: Role) => r === "admin" || r === "vendedor";
export const isAdmin = (r: Role) => r === "admin";
