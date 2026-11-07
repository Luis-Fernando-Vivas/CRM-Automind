"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/app/session-context";
import { ScoreBadge } from "@/components/leads/cells";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/primitives";
import { MACRO_CATEGORIES } from "@/lib/parsers/category";
import { computeLeadScore, DEFAULT_SCORE_WEIGHTS, maxPossibleScore, type ScoreInput, type ScoreWeights } from "@/lib/scoring";
import { api, cn } from "@/lib/utils";

const EXAMPLES: { label: string; input: ScoreInput }[] = [
  { label: "Dentista con 2 fallos legales, GA + Meta Pixel sin aviso, 6,1 s, email y teléfono", input: { nLegales: 2, problemCount: 3, trackersWithoutNoticeCount: 2, loadTimeSec: 6.1, hasEmail: true, hasPhone: true, leadType: "fallo_privacidad" } },
  { label: "Restaurante con web caída y teléfono", input: { nLegales: 0, problemCount: 1, trackersWithoutNoticeCount: 0, loadTimeSec: null, hasEmail: false, hasPhone: true, leadType: "web_caida" } },
  { label: "Clínica sin web con teléfono, email y dirección", input: { nLegales: null, problemCount: 0, trackersWithoutNoticeCount: 0, loadTimeSec: null, hasEmail: true, hasPhone: true, leadType: "sin_web", hasAddress: true, macro: "Salud" } },
  { label: "Peluquería solo en Instagram, con teléfono", input: { nLegales: null, problemCount: 0, trackersWithoutNoticeCount: 0, loadTimeSec: null, hasEmail: false, hasPhone: true, leadType: "solo_red_social", hasSocial: true, macro: "Belleza y bienestar" } },
  { label: "Tienda de conveniencia sin web ni contacto", input: { nLegales: null, problemCount: 0, trackersWithoutNoticeCount: 0, loadTimeSec: null, hasEmail: false, hasPhone: false, leadType: "sin_web", hasAddress: true, macro: "Alimentación" } },
];

function NumberField({ label, value, onChange, disabled, hint }: { label: string; value: number; onChange: (n: number) => void; disabled: boolean; hint?: string }) {
  return (
    <label className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
      <span>
        {label}
        {hint && <span className="block text-[11px] text-fg-subtle">{hint}</span>}
      </span>
      <span className="flex items-center gap-2">
        <input type="range" min={0} max={50} step={1} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="w-28 accent-[var(--accent)]" aria-label={label} />
        <input type="number" min={0} max={100} value={value} disabled={disabled} onChange={(e) => onChange(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} className="h-7 w-14 rounded-md border border-border bg-surface px-1.5 text-right text-[13px] tabular" aria-label={`${label} (valor)`} />
      </span>
    </label>
  );
}

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
      <h2 className="text-[15px] font-medium">{title}</h2>
      {description && <p className="mt-0.5 text-[12px] text-fg-muted">{description}</p>}
      <div className="mt-3 divide-y divide-border">{children}</div>
    </section>
  );
}

export function ScoreSettings() {
  const me = useSession();
  const isAdmin = me.role === "admin";
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["score-weights"], queryFn: () => api<ScoreWeights>("/api/settings/score") });
  const [w, setW] = useState<ScoreWeights | null>(null);
  useEffect(() => {
    if (data) setW(data);
  }, [data]);

  const save = useMutation({
    mutationFn: (weights: ScoreWeights) => api<{ updated: number; ms: number }>("/api/settings/score", { method: "PUT", json: weights }),
    onSuccess: (r) => {
      toast.success(`Pesos guardados · ${r.updated.toLocaleString("es-ES")} leads recalculados en ${(r.ms / 1000).toFixed(1)} s`);
      qc.invalidateQueries({ queryKey: ["score-weights"] });
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["lead"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const preview = useMemo(() => (w ? EXAMPLES.map((e) => ({ ...e, score: computeLeadScore(e.input, w) })) : []), [w]);
  if (!w) return <div className="mx-auto max-w-5xl space-y-4 p-6">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-40 w-full rounded-2xl" />)}</div>;

  const set = (fn: (d: ScoreWeights) => void) => {
    const next = structuredClone(w);
    fn(next);
    setW(next);
  };
  const changed = JSON.stringify(w) !== JSON.stringify(data);
  const dis = !isAdmin;

  return (
    <div className="mx-auto grid max-w-5xl gap-4 p-4 md:p-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <Card title="Perfil privacidad" description={`Leads con web analizada (fallo de privacidad y web caída). Máximo posible: ${maxPossibleScore(w, "privacy")} puntos → se normaliza a 100.`}>
          <NumberField disabled={dis} label="Puntos por problema legal" value={w.nLegales.perUnit} onChange={(n) => set((d) => void (d.nLegales.perUnit = n))} />
          <NumberField disabled={dis} label="Tope problemas legales" value={w.nLegales.max} onChange={(n) => set((d) => void (d.nLegales.max = n))} />
          <NumberField disabled={dis} label="Puntos por problema detectado" value={w.problems.perUnit} onChange={(n) => set((d) => void (d.problems.perUnit = n))} />
          <NumberField disabled={dis} label="Tope problemas detectados" value={w.problems.max} onChange={(n) => set((d) => void (d.problems.max = n))} />
          <NumberField disabled={dis} label="Puntos por rastreador sin aviso" value={w.trackersWithoutNotice.perUnit} onChange={(n) => set((d) => void (d.trackersWithoutNotice.perUnit = n))} />
          <NumberField disabled={dis} label="Tope rastreadores sin aviso" value={w.trackersWithoutNotice.max} onChange={(n) => set((d) => void (d.trackersWithoutNotice.max = n))} />
          <NumberField disabled={dis} label="Umbral de lentitud (s)" value={w.slowness.thresholdSec} onChange={(n) => set((d) => void (d.slowness.thresholdSec = n))} hint="A partir de aquí suma puntos" />
          <NumberField disabled={dis} label="Puntos por segundo extra" value={w.slowness.perSecond} onChange={(n) => set((d) => void (d.slowness.perSecond = n))} />
          <NumberField disabled={dis} label="Tope lentitud" value={w.slowness.max} onChange={(n) => set((d) => void (d.slowness.max = n))} />
          <NumberField disabled={dis} label="Tiene email" value={w.hasEmail} onChange={(n) => set((d) => void (d.hasEmail = n))} />
          <NumberField disabled={dis} label="Tiene teléfono" value={w.hasPhone} onChange={(n) => set((d) => void (d.hasPhone = n))} />
          <NumberField disabled={dis} label="Tipo: fallo de privacidad" value={w.leadType.fallo_privacidad} onChange={(n) => set((d) => void (d.leadType.fallo_privacidad = n))} />
          <NumberField disabled={dis} label="Tipo: web caída" value={w.leadType.web_caida} onChange={(n) => set((d) => void (d.leadType.web_caida = n))} />
        </Card>

        <Card title="Perfil presencia digital" description={`Leads sin web o solo con redes sociales: se valora la contactabilidad y el valor de la categoría. Máximo: ${maxPossibleScore(w, "presence")} puntos.`}>
          <NumberField disabled={dis} label="Tiene teléfono" value={w.presence.hasPhone} onChange={(n) => set((d) => void (d.presence.hasPhone = n))} />
          <NumberField disabled={dis} label="Tiene email" value={w.presence.hasEmail} onChange={(n) => set((d) => void (d.presence.hasEmail = n))} />
          <NumberField disabled={dis} label="Tiene Facebook o Instagram" value={w.presence.hasSocial} onChange={(n) => set((d) => void (d.presence.hasSocial = n))} />
          <NumberField disabled={dis} label="Tiene dirección" value={w.presence.hasAddress} onChange={(n) => set((d) => void (d.presence.hasAddress = n))} />
          <NumberField disabled={dis} label="Bonus «solo red social»" value={w.presence.soloRedSocialBonus} onChange={(n) => set((d) => void (d.presence.soloRedSocialBonus = n))} />
          <NumberField disabled={dis} label="Categoría de alto valor" value={w.presence.highValueMacroPoints} onChange={(n) => set((d) => void (d.presence.highValueMacroPoints = n))} />
          <div className="py-2.5">
            <p className="mb-2 text-[12px] text-fg-muted">Macro-categorías de alto valor</p>
            <div className="flex flex-wrap gap-1.5">
              {MACRO_CATEGORIES.map((m) => {
                const on = w.presence.highValueMacros.includes(m);
                return (
                  <button
                    key={m}
                    disabled={dis}
                    aria-pressed={on}
                    onClick={() => set((d) => void (d.presence.highValueMacros = on ? d.presence.highValueMacros.filter((x) => x !== m) : [...d.presence.highValueMacros, m]))}
                    className={cn("h-7 rounded-full border px-2.5 text-[12px] transition-colors disabled:opacity-60", on ? "border-accent bg-accent-soft text-accent-soft-fg" : "border-border text-fg-muted hover:border-border-strong")}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>
        </Card>
      </div>

      <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <Card title="Previsualización" description="Cómo puntuarían leads de ejemplo con estos pesos.">
          {preview.map((p) => (
            <div key={p.label} className="flex items-center gap-3 py-2 text-[12px]">
              <span className="min-w-0 flex-1 text-fg-muted">{p.label}</span>
              <ScoreBadge score={p.score} />
            </div>
          ))}
        </Card>
        {isAdmin ? (
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setW(structuredClone(DEFAULT_SCORE_WEIGHTS))}>
              <RotateCcw /> Valores por defecto
            </Button>
            <Button variant="primary" className="flex-1" disabled={!changed || save.isPending} onClick={() => save.mutate(w)}>
              {save.isPending ? <Loader2 className="animate-spin" /> : null}
              Guardar y recalcular
            </Button>
          </div>
        ) : (
          <p className="rounded-xl border border-border bg-surface-2 p-3 text-[12px] text-fg-muted">Solo los administradores pueden modificar los pesos.</p>
        )}
      </div>
    </div>
  );
}
