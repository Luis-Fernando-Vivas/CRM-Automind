import { Suspense } from "react";
import { SeguimientoView } from "@/components/board/seguimiento-view";
import { ClientOnly } from "@/components/app/client-only";
import { ViewSkeleton } from "@/components/app/view-skeleton";

export const metadata = { title: "Seguimiento" };

export default function SeguimientoPage() {
  return (
    <Suspense fallback={<ViewSkeleton title="Seguimiento" />}>
      <ClientOnly fallback={<ViewSkeleton title="Seguimiento" />}>
        <SeguimientoView />
      </ClientOnly>
    </Suspense>
  );
}
