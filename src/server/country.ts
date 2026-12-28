import "server-only";
import { cookies } from "next/headers";
import { PAIS_COOKIE, parseScope, type Scope } from "@/lib/country";

/** País activo de la petición, o "Todos" (cookie que fija el selector de la barra lateral). */
export async function getScope(): Promise<Scope> {
  const store = await cookies();
  return parseScope(store.get(PAIS_COOKIE)?.value);
}
