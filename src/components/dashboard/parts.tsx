"use client";

import { animate, useReducedMotion } from "framer-motion";
import { Info, Table2 } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/primitives";
import { EASE } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Número que se interpola hasta su nuevo valor (600 ms, misma curva que el resto de la interfaz). */
export function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reduce) {
      setShown(value);
      from.current = value;
      return;
    }
    const controls = animate(from.current, value, { duration: 0.6, ease: EASE, onUpdate: (v) => setShown(v) });
    from.current = value;
    return () => controls.stop();
  }, [value, reduce]);
  return <>{format(shown)}</>;
}

/** Variación con signo frente al periodo anterior. El color indica si el cambio es bueno. */
export function Delta({ current, previous, label }: { current: number; previous: number; label: string }) {
  if (current === 0 && previous === 0) return <span className="text-fg-subtle">Sin cambios {label}</span>;
  const diff = current - previous;
  if (diff === 0) return <span className="text-fg-subtle">Igual que {label}</span>;
  const good = diff > 0;
  return (
    <span className={good ? "text-success" : "text-danger"}>
      {good ? "+" : "−"}
      {Math.abs(diff).toLocaleString("es-ES")} <span className="text-fg-subtle">{label}</span>
    </span>
  );
}

export function StatTile({ label, value, format, foot, info, className }: { label: string; value: number | null; format: (n: number) => string; foot?: ReactNode; info?: string; className?: string }) {
  return (
    <div className={cn("flex min-h-28 flex-col rounded-[14px] border border-border bg-surface p-5", className)}>
      <div className="flex items-center gap-1.5 text-[13px] text-fg-muted">
        {label}
        {info && (
          <Tooltip content={<span className="block max-w-64 font-normal">{info}</span>}>
            <button aria-label={`Qué mide: ${label}`} className="rounded text-fg-subtle hover:text-fg">
              <Info className="size-3.5" />
            </button>
          </Tooltip>
        )}
      </div>
      <div className="mt-2 text-[28px] font-medium leading-none text-fg">{value == null ? "—" : <AnimatedNumber value={value} format={format} />}</div>
      {foot && <div className="mt-auto pt-3 text-[12px]">{foot}</div>}
    </div>
  );
}

/** Tarjeta de gráfico con título, subtítulo y conmutador a vista de tabla (equivalente accesible). */
export function ChartCard({
  title,
  subtitle,
  children,
  table,
  actions,
  className,
  busy,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  table?: ReactNode;
  actions?: ReactNode;
  className?: string;
  busy?: boolean;
}) {
  const [showTable, setShowTable] = useState(false);
  return (
    <section className={cn("flex min-w-0 flex-col rounded-[14px] border border-border bg-surface", className)} aria-label={title}>
      <header className="flex flex-wrap items-start gap-2 px-5 pt-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-medium text-fg">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[13px] text-fg-muted">{subtitle}</p>}
        </div>
        {actions}
        {table && (
          <Button size="icon-sm" variant={showTable ? "soft" : "ghost"} aria-pressed={showTable} aria-label={showTable ? "Ver gráfico" : "Ver como tabla"} title={showTable ? "Ver gráfico" : "Ver como tabla"} onClick={() => setShowTable((s) => !s)}>
            <Table2 />
          </Button>
        )}
      </header>
      <div className={cn("min-h-0 flex-1 px-5 pb-5 pt-3 transition-opacity duration-200", busy && "opacity-60")}>{showTable && table ? table : children}</div>
    </section>
  );
}

export function DataTable({ head, rows, align }: { head: string[]; rows: (string | number)[][]; align?: ("left" | "right")[] }) {
  return (
    <div className="max-h-80 overflow-auto scrollbar-thin">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-b border-border text-left text-[12px] text-fg-subtle">
            {head.map((h, i) => (
              <th key={h} className={cn("py-2 pr-3 font-normal", align?.[i] === "right" && "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border last:border-0">
              {r.map((c, j) => (
                <td key={j} className={cn("py-1.5 pr-3", align?.[j] === "right" && "tabular text-right font-mono")}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const fmtInt = (n: number) => Math.round(n).toLocaleString("es-ES");
export const fmtPct = (n: number) => `${(n * 100).toFixed(n < 0.1 ? 1 : 0)} %`;
export const fmtCad = (n: number) => new Intl.NumberFormat("es-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 }).format(Math.round(n));
export const fmtCompact = (n: number) => (n >= 10_000 ? `${(n / 1000).toLocaleString("es-ES", { maximumFractionDigits: 1 })} k` : n.toLocaleString("es-ES"));
