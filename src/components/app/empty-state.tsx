import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Estado vacío: icono en una caja neutra, título que nombra la situación y la acción útil. */
export function EmptyState({ icon, title, description, action, className }: { icon: ReactNode; title: string; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-16 text-center", className)}>
      <div className="mb-4 flex size-10 items-center justify-center rounded-xl border border-border bg-surface text-fg-muted shadow-sm [&_svg]:size-[18px]">{icon}</div>
      <h3 className="text-[15px] font-medium">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-[14px] text-fg-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border bg-bg px-4 py-3 md:px-6">
      <div className="min-w-0">
        <h1 className="truncate text-[16px] font-medium">{title}</h1>
        {description && <p className="truncate text-[13px] text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}
