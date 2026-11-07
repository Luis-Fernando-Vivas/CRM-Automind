"use client";

import { useState } from "react";
import { nf } from "@/lib/utils";

export interface FunnelStep {
  id: number;
  name: string;
  count: number;
}

/**
 * Embudo como barras horizontales desde una misma línea base (una serie, un tono).
 * Barras ≤ 24 px, extremo de dato redondeado 4 px y base recta; valor en la punta,
 * conversión respecto al paso anterior en tinta tenue.
 */
export function Funnel({ steps }: { steps: FunnelStep[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const top = Math.max(1, steps[0]?.count ?? 1);
  return (
    <ol className="space-y-3" aria-label="Embudo de conversión">
      {steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1]!.count : null;
        const conv = prev ? s.count / prev : null;
        const total = steps[0]?.count ? s.count / steps[0].count : null;
        return (
          <li
            key={s.id}
            tabIndex={0}
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover(null)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            className="rounded-md outline-offset-4"
            aria-label={`${s.name}: ${s.count}${conv != null ? `, ${Math.round(conv * 100)} % del paso anterior` : ""}`}
          >
            <div className="mb-1 flex items-baseline gap-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate text-fg">{s.name}</span>
              {hover === i && total != null && i > 0 && <span className="text-[12px] text-fg-subtle">{Math.round(total * 100)} % del total</span>}
              <span className="tabular w-14 text-right font-mono text-[12px] text-fg-subtle">{conv == null ? "" : `${Math.round(conv * 100)} %`}</span>
            </div>
            <div className="flex h-5 items-center gap-2">
              <div
                className="h-5 rounded-r-[4px] bg-chart-accent transition-opacity duration-150"
                style={{ width: `${s.count ? Math.max(1, (s.count / top) * 85) : 0}%`, opacity: hover == null || hover === i ? 1 : 0.55 }}
              />
              <span className="tabular font-mono text-[12px] text-fg">{nf.format(s.count)}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
