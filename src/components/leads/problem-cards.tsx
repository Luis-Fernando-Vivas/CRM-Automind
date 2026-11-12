"use client";

import { motion } from "framer-motion";
import { AlertTriangle, ChevronDown, Cookie, Gauge, Globe2, LockOpen, ServerCrash, ShieldOff, Smartphone, UserX } from "lucide-react";
import { useState } from "react";
import type { Pais } from "@/lib/country";
import { leadTypePitch, LEGAL_DISCLAIMER, problemInfo, type ProblemInfo } from "@/lib/legal/problem-info";
import { motionFast } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { LEAD_TYPE_META } from "./labels";

const ICONS: Record<ProblemInfo["icon"], typeof Cookie> = {
  "shield-off": ShieldOff,
  "user-x": UserX,
  cookie: Cookie,
  gauge: Gauge,
  "server-crash": ServerCrash,
  "lock-open": LockOpen,
  smartphone: Smartphone,
  alert: AlertTriangle,
};

const SEVERITY: Record<ProblemInfo["severity"], { label: string; color: string }> = {
  alta: { label: "Riesgo alto", color: "var(--danger)" },
  media: { label: "Riesgo medio", color: "var(--warning)" },
  baja: { label: "Riesgo bajo", color: "var(--fg-subtle)" },
};

/** Etiqueta de cita legal en monoespaciada: la firma visual del diagnóstico. */
export function Cite({ children }: { children: string }) {
  return <span className="inline-flex h-5 items-center rounded-[4px] border border-border px-1.5 font-mono text-[11px] text-fg-muted">{children}</span>;
}

function Finding({ tag, index, pais, isQuebec, extra, defaultOpen }: { tag: string; index: number; pais: Pais; isQuebec: boolean; extra?: string; defaultOpen: boolean }) {
  const info = problemInfo(tag, pais);
  const Icon = ICONS[info.icon];
  const [open, setOpen] = useState(defaultOpen);
  const sev = SEVERITY[info.severity];
  return (
    <li className="border-t border-border first:border-t-0">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2">
        <span className="mt-0.5 w-5 shrink-0 font-mono text-[12px] text-fg-subtle tabular">{String(index + 1).padStart(2, "0")}</span>
        <Icon className="mt-0.5 size-4 shrink-0 text-fg-muted" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[14px] font-medium">{info.title}</span>
            {extra && <span className="font-mono text-[12px] text-fg-subtle">{extra}</span>}
          </span>
          <span className="mt-0.5 block text-[13px] text-fg-muted">{info.summary}</span>
          <span className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1.5 text-[12px] text-fg-muted">
              <span aria-hidden className="size-1.5 rounded-full" style={{ backgroundColor: sev.color }} />
              {sev.label}
            </span>
            {(info.cites ?? []).map((c) => (
              <Cite key={c}>{c}</Cite>
            ))}
          </span>
        </span>
        <ChevronDown className={cn("mt-1 size-4 shrink-0 text-fg-subtle transition-transform duration-200 ease-out", open && "rotate-180")} />
      </button>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={motionFast} className="space-y-2 pb-4 pl-[60px] pr-4 text-[13px] leading-relaxed">
          {info.laws.map((law) => (
            <p key={law.name}>
              <span className="text-fg">
                {law.name}
                {law.quebecOnly && !isQuebec && " (si opera en Quebec)"} ·{" "}
              </span>
              <span className="text-fg-muted">{law.text}</span>
            </p>
          ))}
          <p className="border-l-2 border-accent pl-3 text-fg">{info.pitch}</p>
        </motion.div>
      )}
    </li>
  );
}

export function Diagnosis({
  tipoLead,
  problemas,
  rastreadoresSinAviso,
  tiempoCarga,
  provincia,
  pais = "CA",
  idioma,
}: {
  tipoLead: string;
  problemas: string[];
  rastreadoresSinAviso: string[];
  tiempoCarga: number | null;
  provincia: string;
  pais?: Pais;
  idioma: string | null;
}) {
  const pitch = leadTypePitch(tipoLead, pais);
  const meta = LEAD_TYPE_META[tipoLead];
  const isQuebec = pais === "CA" && provincia === "QC";
  const high = problemas.filter((p) => problemInfo(p, pais).severity === "alta").length;
  return (
    <div className="overflow-hidden rounded-[14px] border border-border bg-surface">
      {pitch && (
        <div className="flex items-start gap-3 border-b border-border bg-surface-2 px-4 py-3">
          <Globe2 className="mt-0.5 size-4 shrink-0 text-fg-muted" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[14px] font-medium">
                <span aria-hidden className="size-1.5 rounded-full" style={{ backgroundColor: meta?.color }} />
                {pitch.title}
              </span>
              {problemas.length > 0 && (
                <span className="font-mono text-[12px] text-fg-subtle">
                  {problemas.length} {problemas.length === 1 ? "hallazgo" : "hallazgos"}
                  {high > 0 && ` · ${high} de riesgo alto`}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[13px] text-fg-muted">{pitch.summary}</p>
            {isQuebec && idioma !== "fr" && (
              <p className="mt-1 text-[13px] text-fg-muted">Negocio en Quebec: la Carta de la lengua francesa exige que la información comercial, incluida la web, esté disponible en francés.</p>
            )}
          </div>
        </div>
      )}
      {problemas.length > 0 && (
        <ol>
          {problemas.map((p, i) => (
            <Finding
              key={p}
              tag={p}
              index={i}
              defaultOpen={i === 0}
              pais={pais}
              isQuebec={isQuebec}
              extra={p === "lenta" && tiempoCarga ? `${tiempoCarga.toFixed(1)} s` : p === "rastreadores_sin_aviso" && rastreadoresSinAviso.length ? rastreadoresSinAviso.join(", ") : undefined}
            />
          ))}
        </ol>
      )}
      {problemas.length > 0 && <p className="border-t border-border px-4 py-2 text-[12px] text-fg-subtle">{LEGAL_DISCLAIMER}</p>}
    </div>
  );
}
