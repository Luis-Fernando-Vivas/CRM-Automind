import "server-only";
import { cookies } from "next/headers";
import { PAIS_COOKIE, type Pais, parsePais } from "@/lib/country";

/** País activo de la petición (cookie que fija el selector de la barra lateral). */
export async function getPais(): Promise<Pais> {
  const store = await cookies();
  return parsePais(store.get(PAIS_COOKIE)?.value);
}
