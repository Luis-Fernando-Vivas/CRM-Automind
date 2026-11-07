import { ClientOnly } from "@/components/app/client-only";
import { ViewSkeleton } from "@/components/app/view-skeleton";
import { DashboardView } from "@/components/dashboard/dashboard-view";

export const metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <ClientOnly fallback={<ViewSkeleton title="Dashboard" />}>
      <DashboardView />
    </ClientOnly>
  );
}
