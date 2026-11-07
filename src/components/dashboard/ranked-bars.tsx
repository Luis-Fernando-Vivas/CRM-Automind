"use client";

import Link from "next/link";
import { cn, nf } from "@/lib/utils";

export interface RankedItem {
  key: string;
  label: string;
  value: number;
  href?: string;
}

/**
 * Lista ordenada con barras finas (forma de parte-del-todo para comparar partes).
 * Una sola tinta neutra; el acento solo en la fila destacada o al pasar el ratón.
 * Etiquetas y cifras en tinta de texto, nunca en el color de la barra.
 */
export function RankedBars({ items, max = 8, total, highlight, unit = "leads" }: { items: RankedItem[]; max?: number; total?: number; highlight?: string; unit?: string }) {
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, max);
  const tail = sorted.slice(max);
  const rows = tail.length ? [...head, { key: "__other", label: `Otros (${tail.length})`, value: tail.reduce((s, x) => s + x.value, 0) }] : head;
  const top = Math.max(1, ...rows.map((r) => r.value));
  const sum = total ?? rows.reduce((s, r) => s + r.value, 0);

  return (
    <ul className="space-y-2.5" role="list">
      {rows.map((r) => {
        const pct = sum ? r.value / sum : 0;
        const content = (
          <>
            <div className="flex items-baseline gap-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate text-fg">{r.label}</span>
              <span className="tabular font-mono text-fg">{nf.format(r.value)}</span>
              <span className="tabular w-12 text-right font-mono text-[12px] text-fg-subtle">{(pct * 100).toFixed(pct < 0.01 && pct > 0 ? 1 : 0)} %</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-chart-grid" aria-hidden>
              <div
                className={cn("h-full rounded-full transition-[background-color] duration-150", r.key === highlight ? "bg-chart-accent" : "bg-chart-bar group-hover/rb:bg-chart-accent")}
                style={{ width: `${Math.max(1.5, (r.value / top) * 100)}%` }}
              />
            </div>
          </>
        );
        return (
          <li key={r.key} className="group/rb" aria-label={`${r.label}: ${nf.format(r.value)} ${unit}, ${(pct * 100).toFixed(1)} %`}>
            {"href" in r && r.href ? (
              <Link href={r.href} className="block rounded-md outline-offset-4">
                {content}
              </Link>
            ) : (
              content
            )}
          </li>
        );
      })}
    </ul>
  );
}
