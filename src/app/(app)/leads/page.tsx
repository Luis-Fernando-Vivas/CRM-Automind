import { Suspense } from "react";
import { LeadsExplorer } from "@/components/leads/leads-explorer";
import { ClientOnly } from "@/components/app/client-only";
import { ViewSkeleton } from "@/components/app/view-skeleton";

export const metadata = { title: "Leads" };

export default function LeadsPage() {
  return (
    <Suspense fallback={<ViewSkeleton title="Leads" />}>
      <ClientOnly fallback={<ViewSkeleton title="Leads" />}>
        <LeadsExplorer />
      </ClientOnly>
    </Suspense>
  );
}
