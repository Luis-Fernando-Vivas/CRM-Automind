import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { type Role, SESSION_COOKIE, type SessionUser, verifySession } from "./session";

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  return verifySession(store.get(SESSION_COOKIE)?.value);
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Lanza 401/403 si no hay sesión o el rol no está permitido. */
export async function requireUser(roles?: Role[]): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, "No autenticado");
  if (roles && !roles.includes(user.role)) throw new HttpError(403, "No tienes permisos para esta acción");
  return user;
}

export const EDITORS: Role[] = ["admin", "vendedor"];
export const ADMINS: Role[] = ["admin"];

/** Envuelve un route handler: convierte HttpError y ZodError en respuestas JSON coherentes. */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof HttpError) return NextResponse.json({ error: err.message }, { status: err.status });
      // Cuerpo vacío o JSON inválido (p. ej. una petición cancelada a medio enviar): error del cliente, no del servidor
      if (err instanceof SyntaxError) return NextResponse.json({ error: "Cuerpo de la petición no válido" }, { status: 400 });
      if (err && typeof err === "object" && "issues" in err) {
        return NextResponse.json({ error: "Datos no válidos", issues: (err as { issues: unknown }).issues }, { status: 400 });
      }
      console.error(err);
      return NextResponse.json({ error: "Error interno" }, { status: 500 });
    }
  };
}
