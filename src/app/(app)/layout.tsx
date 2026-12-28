import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { CountryProvider } from "@/components/app/country-context";
import { SessionProvider } from "@/components/app/session-context";
import { AppShell } from "@/components/app/sidebar";
import { getSessionUser } from "@/server/auth/guard";
import { getScope } from "@/server/country";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const pais = await getScope();
  return (
    <SessionProvider user={user}>
      <CountryProvider initial={pais}>
        <AppShell>{children}</AppShell>
      </CountryProvider>
    </SessionProvider>
  );
}
