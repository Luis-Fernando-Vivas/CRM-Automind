"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, KanbanSquare, LineChart, Users } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useCountry } from "@/components/app/country-context";
import { EmptyState } from "@/components/app/empty-state";
import { LEAD_TYPE_META, problemFull } from "@/components/leads/labels";
import { useUsers } from "@/components/leads/use-leads";
import { Button } from "@/components/ui/button";
import { Avatar, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Skeleton } from "@/components/ui/primitives";
import { ALL, type Amounts, formatAmounts, hasAmount, hasRegionCatalog } from "@/lib/country";
import { api, cn, nf } from "@/lib/utils";
import type { DashboardData } from "@/server/dashboard";

import { Funnel } from "./funnel";
import { ChartCard, DataTable, Delta, fmtInt, fmtPct, StatTile } from "./parts";
import { RankedBars } from "./ranked-bars";
import { RegionMap } from "./region-map";
import { WeeklyChart } from "./weekly-chart";

const PRESETS = [
  { id: "7d", label: "7 días", days: 7, vs: "vs 7 días anteriores" },
  { id: "30d", label: "30 días", days: 30, vs: "vs 30 días anteriores" },
  { id: "90d", label: "90 días", days: 90, vs: "vs 90 días anteriores" },
  { id: "365d", label: "12 meses", days: 365, vs: "vs 12 meses anteriores" },
] as const;
type PresetId = (typeof PRESETS)[number]["id"];

const METRICS = [
  { id: "total", label: "Leads" },
  { id: "fallo", label: "Fallo de privacidad" },
  { id: "contactables", label: "Con email o teléfono" },
  { id: "contactados", label: "Contactados" },
  { id: "en_pipeline", label: "En el pipeline" },
] as const;
type MetricId = (typeof METRICS)[number]["id"];

const rangeFmt = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" });

function rangeFor(days: number) {
  const to = new Date();
  to.setHours(0, 0, 0, 0);
  to.setDate(to.getDate() + 1);
  const from = new Date(to);
  from.setDate(from.getDate() - days);
  return { from: from.toISOString(), to: to.toISOString() };
}

const countryHref = (code: string) => `/leads?f=${encodeURIComponent(JSON.stringify({ conjunction: "and", conditions: [{ field: "pais", op: "in", value: [code] }] }))}`;

export function DashboardView() {
  const { pais, meta } = useCountry();
  const fmtMoney = (a: Amounts) => formatAmounts(a, pais);
  const [preset, setPreset] = useState<PresetId>("90d");
  const [userId, setUserId] = useState<number | null>(null);
  const [metric, setMetric] = useState<MetricId>("total");
  const p = PRESETS.find((x) => x.id === preset)!;
  const range = useMemo(() => rangeFor(p.days), [p.days]);
  const { data: users = [] } = useUsers();
  const sellers = users.filter((u) => u.role !== "lectura");
  const user = sellers.find((u) => u.id === userId);

  const q = useQuery({
    queryKey: ["dashboard", pais, range, userId],
    queryFn: () => api<DashboardData & { ms: number }>(`/api/dashboard?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}${userId ? `&userId=${userId}` : ""}`),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const d = q.data;
  const busy = q.isFetching && !q.isLoading;
  const k = d?.kpis;
  const lastDay = new Date(new Date(range.to).getTime() - 1);

  const crmEmpty = !!d && d.weekly.every((w) => w.contactos === 0 && w.entradas === 0) && d.funnel.every((f) => f.count === 0);
  const provinceValues = (d?.provinces ?? []).map((pr) => ({ code: pr.code, name: pr.name, value: pr[metric] }));
  const regionBars = provinceValues.map((v) => ({ key: v.code, label: v.name, value: v.value, href: pais === ALL ? countryHref(v.code) : `/leads?provincia=${encodeURIComponent(v.code)}` })).filter((v) => pais !== ALL || v.value > 0);
  const metricLabel = METRICS.find((m) => m.id === metric)!.label;

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <header className="flex min-h-14 flex-wrap items-center gap-3 border-b border-border bg-bg px-4 py-3 md:px-6">
        <h1 className="text-[16px] font-medium">Dashboard</h1>
        <span className="font-mono text-[12px] text-fg-subtle">{meta.name}</span>
        <span className="text-[13px] text-fg-muted">
          {rangeFmt.format(new Date(range.from))} – {rangeFmt.format(lastDay)}
          {user && ` · ${user.name}`}
        </span>
      </header>

      <div className="mx-auto max-w-[1600px] space-y-4 px-4 py-4 md:px-6">
        {/* Filtros: una fila, encima de todo lo que acotan */}
        <div className="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Periodo" className="flex items-center rounded-lg border border-border bg-surface p-0.5">
            {PRESETS.map((x) => (
              <button
                key={x.id}
                role="radio"
                aria-checked={preset === x.id}
                onClick={() => setPreset(x.id)}
                className={cn("h-7 rounded-md px-2.5 text-[13px] transition-colors", preset === x.id ? "bg-surface-3 text-fg" : "text-fg-muted hover:text-fg")}
              >
                {x.label}
              </button>
            ))}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="md" variant="secondary">
                {user ? <Avatar name={user.name} color={user.avatar_color} size={18} /> : <Users />}
                {user ? user.name : "Todo el equipo"}
                <ChevronDown className="text-fg-subtle" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={() => setUserId(null)}>
                <Check className={cn(userId != null && "opacity-0")} /> Todo el equipo
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {sellers.map((u) => (
                <DropdownMenuItem key={u.id} onSelect={() => setUserId(u.id)}>
                  <Check className={cn(userId !== u.id && "opacity-0")} /> {u.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {d && <span className="ml-auto font-mono text-[12px] text-fg-subtle">{d.ms} ms</span>}
        </div>

        {/* KPIs */}
        <div className={cn("grid grid-cols-2 gap-3 transition-opacity duration-200 md:grid-cols-3 xl:grid-cols-6", busy && "opacity-60")}>
          {!k ? (
            Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-28 rounded-[14px]" />)
          ) : (
            <>
              <StatTile label="Leads en la base" value={k.totalLeads} format={fmtInt} foot={<span className="text-fg-subtle">{nf.format(k.conEmail)} con email · {nf.format(k.conTelefono)} con teléfono</span>} />
              <StatTile
                label="Contactados"
                value={k.contactados}
                format={fmtInt}
                info="Leads distintos con al menos una llamada, email, mensaje, visita o reunión registrada en el periodo"
                foot={<Delta current={k.contactados} previous={k.contactadosPrev} label={p.vs} />}
              />
              <StatTile
                label="Tasa de respuesta"
                value={k.tasaRespuesta}
                format={fmtPct}
                info="De los leads que entraron al pipeline en el periodo, porcentaje que pasó de la primera etapa"
                foot={<span className="text-fg-subtle">{k.cohorte ? `${nf.format(k.cohorte)} entradas al pipeline` : "Sin entradas en el periodo"}</span>}
              />
              <StatTile label="Reuniones" value={k.reuniones} format={fmtInt} info="Leads con una reunión registrada o movidos a una etapa de reunión en el periodo" foot={<Delta current={k.reuniones} previous={k.reunionesPrev} label={p.vs} />} />
              <StatTile label="Tratos ganados" value={k.ganados} format={fmtInt} info="Leads movidos a una etapa ganada en el periodo" foot={hasAmount(k.valorGanado) ? <span className="text-fg-muted">{fmtMoney(k.valorGanado)}</span> : <Delta current={k.ganados} previous={k.ganadosPrev} label={p.vs} />} />
              <StatTile label="Valor del pipeline" value={pais === ALL ? null : (k.valorPipeline[pais] ?? 0)} text={pais === ALL ? fmtMoney(k.valorPipeline) : undefined} format={(n) => fmtMoney(pais === ALL ? {} : { [pais]: n })} info="Suma del valor estimado de los leads hoy en etapas abiertas" foot={<span className="text-fg-subtle">{nf.format(k.abiertos)} tratos abiertos</span>} />
            </>
          )}
        </div>

        {/* Gráfico principal + embudo */}
        <div className="grid gap-3 xl:grid-cols-3">
          <ChartCard
            className="xl:col-span-2"
            title="Evolución semanal"
            subtitle="Contactos registrados y entradas al pipeline por semana"
            busy={busy}
            table={d && <DataTable head={["Semana", "Contactos", "Entradas al pipeline"]} align={["left", "right", "right"]} rows={d.weekly.map((w) => [new Date(w.week).toLocaleDateString("es-ES"), w.contactos, w.entradas])} />}
          >
            {!d ? (
              <Skeleton className="h-[300px] w-full" />
            ) : crmEmpty ? (
              <EmptyState
                className="py-12"
                icon={<LineChart />}
                title="Aún no hay actividad en este periodo"
                description="La evolución aparece cuando el equipo envía leads al tablero y registra contactos"
                action={
                  <Button asChild variant="secondary">
                    <Link href="/seguimiento">Ir a Seguimiento</Link>
                  </Button>
                }
              />
            ) : (
              <WeeklyChart data={d.weekly} />
            )}
          </ChartCard>

          <ChartCard
            title="Embudo de conversión"
            subtitle="Leads que entraron al pipeline en el periodo y hasta dónde llegaron"
            busy={busy}
            table={d && <DataTable head={["Etapa", "Leads", "Conversión"]} align={["left", "right", "right"]} rows={d.funnel.map((f, i) => [f.name, f.count, i && d.funnel[i - 1]!.count ? `${Math.round((f.count / d.funnel[i - 1]!.count) * 100)} %` : "—"])} />}
          >
            {!d ? (
              <Skeleton className="h-[300px] w-full" />
            ) : d.funnel[0]?.count ? (
              <Funnel steps={d.funnel} />
            ) : (
              <EmptyState className="py-12" icon={<KanbanSquare />} title="Sin entradas al pipeline" description="El embudo se calcula sobre los leads enviados al tablero en el periodo" />
            )}
          </ChartCard>
        </div>

        {/* Mapa + ranking por provincia / departamento */}
        <div className="grid gap-3 xl:grid-cols-3">
          <ChartCard
            className={hasRegionCatalog(pais) ? "xl:col-span-2" : "xl:col-span-3"}
            title={`Leads por ${meta.region.toLowerCase()}`}
            subtitle={metric === "contactados" ? "Con llamada, email, mensaje, visita o reunión en el periodo" : `Pulsa para abrir los leads de cada ${meta.region.toLowerCase()}`}
            actions={
              <div role="radiogroup" aria-label="Métrica del mapa" className="flex flex-wrap items-center rounded-lg border border-border p-0.5">
                {METRICS.map((m) => (
                  <button
                    key={m.id}
                    role="radio"
                    aria-checked={metric === m.id}
                    onClick={() => setMetric(m.id)}
                    className={cn("h-6 rounded-md px-2 text-[12px] transition-colors", metric === m.id ? "bg-surface-3 text-fg" : "text-fg-muted hover:text-fg")}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            }
            table={d && <DataTable head={[meta.region, "Leads", "Fallo privacidad", "Con email o teléfono", "Contactados", "En pipeline"]} align={["left", "right", "right", "right", "right", "right"]} rows={d.provinces.map((pr) => [pr.name, pr.total, pr.fallo, pr.contactables, pr.contactados, pr.en_pipeline])} />}
          >
            {!d ? <Skeleton className="h-[440px] w-full" /> : hasRegionCatalog(pais) ? <RegionMap pais={pais} values={provinceValues} metricLabel={metricLabel} /> : regionBars.length ? <RankedBars items={regionBars} max={20} /> : <p className="py-6 text-center text-[13px] text-fg-subtle">Ningún lead en esta métrica</p>}
          </ChartCard>
          {/* Sin mapa propio, el ranking ocupa toda la fila */}
          {hasRegionCatalog(pais) && (
            <ChartCard title={`Ranking por ${meta.region.toLowerCase()}`} subtitle={metricLabel}>
              {d ? <RankedBars items={regionBars} max={9} /> : <Skeleton className="h-80 w-full" />}
            </ChartCard>
          )}
        </div>

        {/* Base de leads */}
        <div className="grid gap-3 lg:grid-cols-3">
          <ChartCard title="Problemas más frecuentes" subtitle="Leads afectados por cada hallazgo">
            {d ? <RankedBars items={d.problems.map((x) => ({ key: x.key, label: problemFull(x.key), value: x.n }))} total={d.kpis.totalLeads} max={7} /> : <Skeleton className="h-64 w-full" />}
          </ChartCard>
          <ChartCard title="Tipo de lead" subtitle="Reparto de la base">
            {d ? <RankedBars items={d.types.map((x) => ({ key: x.key, label: LEAD_TYPE_META[x.key]?.label ?? x.key, value: x.n }))} /> : <Skeleton className="h-64 w-full" />}
          </ChartCard>
          <ChartCard title="Categorías" subtitle="Macro-categorías con más negocios">
            {d ? <RankedBars items={d.macros.map((x) => ({ key: x.key, label: x.key, value: x.n }))} max={7} /> : <Skeleton className="h-64 w-full" />}
          </ChartCard>
        </div>

        {/* Equipo */}
        <div className="grid gap-3 xl:grid-cols-3">
          <ChartCard className="xl:col-span-2" title="Actividad por vendedor" subtitle="En el periodo seleccionado" busy={busy}>
            {!d ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-left text-[12px] text-fg-subtle">
                      <th className="py-2 pr-3 font-normal">Vendedor</th>
                      <th className="py-2 pr-3 text-right font-normal">Contactos</th>
                      <th className="py-2 pr-3 text-right font-normal">Reuniones</th>
                      <th className="py-2 pr-3 text-right font-normal">Tratos abiertos</th>
                      <th className="py-2 pr-3 text-right font-normal">Ganados</th>
                      <th className="py-2 text-right font-normal">Valor ganado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.sellers.map((s) => (
                      <tr key={s.id} className="border-b border-border last:border-0">
                        <td className="py-2 pr-3">
                          <span className="flex items-center gap-2">
                            <Avatar name={s.name} color={s.avatar_color} size={20} /> {s.name}
                          </span>
                        </td>
                        {[s.contactos, s.reuniones, s.asignados, s.ganados].map((v, i) => (
                          <td key={i} className={cn("tabular py-2 pr-3 text-right font-mono", v === 0 && "text-fg-subtle")}>
                            {nf.format(v)}
                          </td>
                        ))}
                        <td className={cn("tabular py-2 text-right font-mono", !hasAmount(s.valor_ganado) && "text-fg-subtle")}>{fmtMoney(s.valor_ganado)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </ChartCard>
          <ChartCard title="Motivos de pérdida" subtitle="Leads marcados como perdidos en el periodo" busy={busy}>
            {!d ? (
              <Skeleton className="h-40 w-full" />
            ) : d.lostReasons.length ? (
              <RankedBars items={d.lostReasons.map((r) => ({ key: r.reason, label: r.reason, value: r.n }))} unit="leads perdidos" />
            ) : (
              <p className="py-6 text-center text-[13px] text-fg-subtle">Ningún lead perdido en el periodo</p>
            )}
          </ChartCard>
        </div>
      </div>
    </div>
  );
}
