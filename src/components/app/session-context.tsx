"use client";

import { createContext, type ReactNode, useContext } from "react";
import type { SessionUser } from "@/server/auth/session";

const SessionContext = createContext<SessionUser | null>(null);

export function SessionProvider({ user, children }: { user: SessionUser; children: ReactNode }) {
  return <SessionContext.Provider value={user}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionUser {
  const u = useContext(SessionContext);
  if (!u) throw new Error("useSession fuera de SessionProvider");
  return u;
}

export function useCanEdit(): boolean {
  const u = useSession();
  return u.role === "admin" || u.role === "vendedor";
}
