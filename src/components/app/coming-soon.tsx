import type { ReactNode } from "react";
import { EmptyState, PageHeader } from "./empty-state";

export function ComingSoon({ title, phase, icon, description }: { title: string; phase: number; icon: ReactNode; description: string }) {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title={title} />
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          icon={icon}
          title={`${title} llega en la fase ${phase}`}
          description={description}
        />
      </div>
    </div>
  );
}
