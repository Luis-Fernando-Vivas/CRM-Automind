import { Suspense } from "react";
import { ClientOnly } from "@/components/app/client-only";
import { ViewSkeleton } from "@/components/app/view-skeleton";
import { LeadsExplorer } from "@/components/leads/leads-explorer";

export const metadata = { title: "Mapa" };

/** El mapa es el explorador de Leads en vista mapa: mismos filtros, misma ficha. */
export default function MapaPage() {
  return (
    <Suspense fallback={<ViewSkeleton title="Mapa" />}>
      <ClientOnly fallback={<ViewSkeleton title="Mapa" />}>
        <LeadsExplorer defaultView="map" title="Mapa" />
      </ClientOnly>
    </Suspense>
  );
}
