"use client";

import { Fragment, memo } from "react";
import { Dot } from "@/components/ui/primitives";
import { useCountry } from "@/components/app/country-context";
import { ALL, COUNTRY_META, type Pais } from "@/lib/country";
import { scoreBand } from "@/lib/scoring";
import { cn, fold } from "@/lib/utils";
import { LEAD_TYPE_META, SCORE_BAND } from "./labels";

export const ScoreBadge = memo(function ScoreBadge({ score, size = "sm" }: { score: number; size?: "sm" | "lg" }) {
  const band = scoreBand(score);
  const { color, label } = SCORE_BAND[band];
  if (size === "lg") {
    // Cifra clave de la ficha: anillo fino, solo el arco lleva color
    const r = 23;
    const c = 2 * Math.PI * r;
    return (
      <div className="relative flex size-14 shrink-0 items-center justify-center" role="img" aria-label={`Lead score ${score} de 100 (${label})`}>
        <svg viewBox="0 0 52 52" className="absolute inset-0 -rotate-90">
          <circle cx="26" cy="26" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="2.5" />
          <circle cx="26" cy="26" r={r} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} style={{ transition: "stroke-dashoffset 480ms var(--ease)" }} />
        </svg>
        <span className="tabular font-mono text-[16px]">{score}</span>
      </div>
    );
  }
  return (
    <span title={`${label} · ${score} de 100`} className="tabular inline-flex items-center gap-1.5 font-mono text-[12px]" style={{ color: band === "hot" ? color : band === "warm" ? "var(--fg)" : "var(--fg-muted)" }}>
      <span aria-hidden className="size-1.5 rounded-full" style={{ backgroundColor: color }} />
      {score}
    </span>
  );
});

export function LeadTypeBadge({ type, short }: { type: string; short?: boolean }) {
  const m = LEAD_TYPE_META[type] ?? { label: type, short: type, color: "#888" };
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] text-fg-muted">
      <Dot color={m.color} />
      {short ? m.short : m.label}
    </span>
  );
}

export function StagePill({ name, color }: { name: string; color: string }) {
  return (
    <span
      className="inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-[5px] px-1.5 text-[12px]"
      style={{ backgroundColor: `color-mix(in oklab, ${color} 12%, transparent)`, color: "var(--fg)" }}
    >
      <Dot color={color} className="size-1.5" />
      {name}
    </span>
  );
}

/** Resalta los términos buscados ignorando mayúsculas y acentos. */
export const Highlight = memo(function Highlight({ text, terms, className }: { text: string | null | undefined; terms: string[]; className?: string }) {
  if (!text) return null;
  if (!terms.length) return <span className={className}>{text}</span>;
  const folded = fold(text);
  const ranges: [number, number][] = [];
  for (const t of terms) {
    if (t.length < 1) continue;
    let i = folded.indexOf(t);
    while (i !== -1) {
      ranges.push([i, i + t.length]);
      i = folded.indexOf(t, i + t.length);
    }
  }
  if (!ranges.length) return <span className={className}>{text}</span>;
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  const out: React.ReactNode[] = [];
  let pos = 0;
  merged.forEach(([s, e], i) => {
    if (s > pos) out.push(<Fragment key={`t${i}`}>{text.slice(pos, s)}</Fragment>);
    out.push(
      <mark key={`m${i}`} className="rounded-[3px] bg-accent-soft px-px text-accent-soft-fg">
        {text.slice(s, e)}
      </mark>,
    );
    pos = e;
  });
  if (pos < text.length) out.push(<Fragment key="end">{text.slice(pos)}</Fragment>);
  return <span className={cn(className)}>{out}</span>;
});

/** Código de región junto a la ciudad; en "Todos" también el del país. */
export function RegionTag({ lead }: { lead: { pais: Pais; provincia: string; region: string } }) {
  const { pais: scope } = useCountry();
  return (
    <>
      <span className="max-w-24 shrink-0 truncate font-mono text-[12px] text-fg-subtle" title={lead.region}>{lead.provincia}</span>
      {scope === ALL && <span className="shrink-0 rounded-[4px] border border-border px-1 font-mono text-[11px] text-fg-muted" title={COUNTRY_META[lead.pais].name}>{lead.pais}</span>}
    </>
  );
}
