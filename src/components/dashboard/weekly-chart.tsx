"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { nf } from "@/lib/utils";

export interface WeeklyPoint {
  week: string;
  contactos: number;
  entradas: number;
}

const H = 280;
const M = { top: 16, right: 44, bottom: 28, left: 40 };
const weekFmt = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" });

function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => +(i * step).toFixed(6));
}

const SERIES = [
  { key: "contactos" as const, label: "Contactos registrados", color: "var(--chart-accent)" },
  { key: "entradas" as const, label: "Entradas al pipeline", color: "var(--chart-context)" },
];

/** Gráfico principal: dos series en un solo eje (mismas unidades), forma de énfasis. */
export function WeeklyChart({ data }: { data: WeeklyPoint[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.max(280, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { x, y, ticks, paths } = useMemo(() => {
    const max = Math.max(0, ...data.flatMap((d) => [d.contactos, d.entradas]));
    const ticks = niceTicks(max);
    const top = ticks[ticks.length - 1] || 1;
    const innerW = width - M.left - M.right;
    const innerH = H - M.top - M.bottom;
    const x = (i: number) => M.left + (data.length <= 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
    const y = (v: number) => M.top + innerH - (v / top) * innerH;
    const paths = SERIES.map((s) => ({ ...s, d: data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d[s.key]).toFixed(1)}`).join("") }));
    return { x, y, ticks, paths };
  }, [data, width]);

  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor((width - M.left - M.right) / 64))));
  const last = data.length - 1;
  const a = active != null ? data[active] : null;

  const pick = (clientX: number) => {
    const rect = wrap.current?.getBoundingClientRect();
    if (!rect || !data.length) return;
    const px = clientX - rect.left;
    let best = 0;
    for (let i = 1; i < data.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    setActive(best);
  };

  return (
    <div>
      <ul className="mb-2 flex flex-wrap gap-4 text-[12px] text-fg-muted" aria-label="Leyenda">
        {SERIES.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ backgroundColor: s.color }} />
            {s.label}
          </li>
        ))}
      </ul>
      <div
        ref={wrap}
        className="relative outline-none"
        tabIndex={0}
        role="img"
        aria-label={`Evolución semanal: ${data.length} semanas. Usa las flechas para recorrer los valores`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") setActive((v) => Math.min(last, (v ?? -1) + 1));
          if (e.key === "ArrowLeft") setActive((v) => Math.max(0, (v ?? data.length) - 1));
          if (e.key === "Escape") setActive(null);
        }}
        onBlur={() => setActive(null)}
      >
        <svg width={width} height={H} className="block overflow-visible" aria-hidden>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--chart-axis)" : "var(--chart-grid)"} strokeWidth={1} />
              <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-fg-subtle font-mono text-[11px] tabular">
                {nf.format(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) =>
            i % labelEvery === 0 || i === last ? (
              <text key={d.week} x={x(i)} y={H - 8} textAnchor="middle" className="fill-fg-subtle text-[11px]">
                {weekFmt.format(new Date(d.week))}
              </text>
            ) : null,
          )}

          {/* Contexto debajo, serie principal encima */}
          {[...paths].reverse().map((p) => (
            <path key={p.key} d={p.d} fill="none" stroke={p.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ))}

          {/* Marcadores finales con anillo de superficie + etiqueta directa del valor */}
          {last >= 0 &&
            paths.map((p) => (
              <g key={`end-${p.key}`}>
                <circle cx={x(last)} cy={y(data[last]![p.key])} r={4} fill={p.color} stroke="var(--surface)" strokeWidth={2} />
                <text x={x(last) + 8} y={y(data[last]![p.key])} dy="0.32em" className="fill-fg font-mono text-[12px] tabular">
                  {nf.format(data[last]![p.key])}
                </text>
              </g>
            ))}

          {active != null && (
            <g>
              <line x1={x(active)} x2={x(active)} y1={M.top} y2={H - M.bottom} stroke="var(--chart-axis)" strokeWidth={1} />
              {paths.map((p) => (
                <circle key={p.key} cx={x(active)} cy={y(data[active]![p.key])} r={4} fill={p.color} stroke="var(--surface)" strokeWidth={2} />
              ))}
            </g>
          )}
        </svg>

        {a && active != null && (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-44 rounded-lg border border-border bg-surface px-3 py-2 text-[12px] shadow-md"
            style={x(active) > width - 220 ? { right: width - x(active) + 12 } : { left: x(active) + 12 }}
            role="status"
          >
            <div className="mb-1 text-fg-muted">Semana del {weekFmt.format(new Date(a.week))}</div>
            {SERIES.map((s) => (
              <div key={s.key} className="flex items-center gap-2">
                <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ backgroundColor: s.color }} />
                <span className="tabular font-mono text-[13px] text-fg">{nf.format(a[s.key])}</span>
                <span className="text-fg-muted">{s.label.toLowerCase()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
