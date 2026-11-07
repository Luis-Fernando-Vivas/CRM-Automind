import { Skeleton } from "@/components/ui/primitives";

/** Esqueleto genérico de una vista: cabecera + filas. */
export function ViewSkeleton({ title }: { title: string }) {
  return (
    <div className="flex h-full flex-col" aria-busy="true" aria-label={`Cargando ${title}`}>
      <div className="flex min-h-14 items-center gap-3 border-b border-border px-4 md:px-6">
        <span className="text-[16px] font-medium">{title}</span>
        <Skeleton className="h-8 w-64" />
      </div>
      <div className="space-y-3 p-6">
        {Array.from({ length: 10 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    </div>
  );
}
