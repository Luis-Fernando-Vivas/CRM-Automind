"use client";

import { type ReactNode, useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** true solo tras la hidratación (false en el servidor y durante el primer render del cliente). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

/**
 * Renderiza los hijos solo en el cliente. Para vistas cuyos datos vienen de la caché de
 * TanStack Query: evita desajustes de hidratación cuando la caché se llena antes de que
 * se hidrate un límite de Suspense.
 */
export function ClientOnly({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  return useHydrated() ? <>{children}</> : <>{fallback}</>;
}
