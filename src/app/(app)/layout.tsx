import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SessionProvider } from "@/components/app/session-context";
import { AppShell } from "@/components/app/sidebar";
import { getSessionUser } from "@/server/auth/guard";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return (
    <SessionProvider user={user}>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
