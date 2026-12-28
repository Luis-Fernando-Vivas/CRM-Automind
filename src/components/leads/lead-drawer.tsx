"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Ban, Check, ChevronDown, ChevronUp, Copy, ExternalLink, Facebook, Globe, Instagram, Mail, Pencil, Phone, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { useCanEdit } from "@/components/app/session-context";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Dot, Input, Popover, PopoverContent, PopoverTrigger, Skeleton, Switch, Tooltip } from "@/components/ui/primitives";
import { NONE } from "@/lib/leads/filters";
import { formatPhone } from "@/lib/parsers/phone";
import { motionEnter, motionMenu } from "@/lib/motion";
import { api, cn, initials, relativeTime } from "@/lib/utils";
import { type ActivityRow, ActivityPanel } from "./activity-panel";
import { EditLeadDialog } from "./edit-lead-dialog";
import { LeadTypeBadge, ScoreBadge, StagePill } from "./cells";
import { CITY_SOURCE_LABEL, IDIOMA_LABEL } from "./labels";
import { MiniMap } from "./mini-map";
import { OptionList } from "./option-list";
import { Diagnosis } from "./problem-cards";
import { COUNTRY_META, type Pais } from "@/lib/country";
import { useFacets } from "./use-leads";

interface LeadDetail {
  lead: Record<string, unknown> & {
    id: number;
    nombre: string;
    pais: Pais;
    provincia: string;
    region: string;
    ciudad: string | null;
    ciudad_origen: string | null;
    direccion: string | null;
    postal: string | null;
    postal_raw: string | null;
    lat: number | null;
    lon: number | null;
    categoria_label: string;
    categoria_raw: string | null;
    categoria_valor: string | null;
    macro_categoria: string;
    tipo_lead: string;
    web: string | null;
    email: string | null;
    otros_emails: string[];
    telefono_e164: string | null;
    telefono_raw: string | null;
    telefono_ext: string | null;
    facebook_raw: string | null;
    instagram_raw: string | null;
    telefonos_extra: string[];
    facebook_url: string | null;
    instagram_url: string | null;
    n_legales: number | null;
    problemas: string[];
    rastreadores: string[];
    rastreadores_sin_aviso: string[];
    tiempo_carga: number | null;
    idioma_web: string | null;
    score: number;
    stage_id: number | null;
    stage_kind: string | null;
    assigned_to: number | null;
    priority: string | null;
    next_follow_up_at: string | null;
    deal_value: string | null;
    consent: string;
    do_not_contact: boolean;
    lost_reason: string | null;
    last_contact_at: string | null;
    fuente: string;
  };
  tags: { id: number; name: string; color: string }[];
  activities: ActivityRow[];
  duplicates: { id: number; nombre: string; ciudad: string | null; provincia: string; email: string | null; telefono_e164: string | null; reason: string; status: string }[];
}

const LOST_REASONS = ["Precio", "Ya tiene proveedor", "No responde", "No ve el riesgo", "Momento inadecuado", "Otro"];
const PRIORITIES = [
  { value: "baja", label: "Baja", color: "#8e8c99" },
  { value: "media", label: "Media", color: "#3e63dd" },
  { value: "alta", label: "Alta", color: "#f76b15" },
  { value: "urgente", label: "Urgente", color: "#e5484d" },
];
const CONSENT = [
  { value: "desconocido", label: "Desconocido" },
  { value: "implicito", label: "Implícito (relación comercial / dato publicado)" },
  { value: "expreso", label: "Expreso" },
  { value: "retirado", label: "Retirado" },
];
const DUP_REASON: Record<string, string> = { email: "mismo email", telefono: "mismo teléfono", nombre_direccion: "mismo nombre y dirección" };

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Tooltip content={done ? "Copiado" : `Copiar ${label}`}>
      <button
        onClick={async () => {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        }}
        aria-label={`Copiar ${label}`}
        className="rounded-md p-1 text-fg-subtle opacity-0 transition hover:bg-surface-3 hover:text-fg focus-visible:opacity-100 group-hover/f:opacity-100"
      >
        {done ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
      </button>
    </Tooltip>
  );
}

function Field({ label, children, copy }: { label: string; children: ReactNode; copy?: string | null }) {
  return (
    <div className="group/f grid grid-cols-[120px_1fr_auto] items-center gap-2 py-1 text-[14px]">
      <span className="text-fg-subtle">{label}</span>
      <span className="min-w-0 break-words">{children ?? <span className="text-fg-subtle">—</span>}</span>
      {copy ? <CopyButton value={copy} label={label.toLowerCase()} /> : <span className="w-6" />}
    </div>
  );
}

function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="px-6 py-5">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[13px] text-fg-subtle">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

function PickerField({
  label,
  display,
  options,
  value,
  onChange,
  disabled,
  multi,
}: {
  label: string;
  display: ReactNode;
  options: { value: string; label: string; color?: string }[];
  value: string[];
  onChange: (v: string[]) => void;
  disabled?: boolean;
  multi?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="grid grid-cols-[120px_1fr] items-center gap-2 py-0.5 text-[14px]">
      <span className="text-fg-subtle">{label}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild disabled={disabled}>
          <button className="flex min-h-7 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-left transition-colors hover:bg-surface-2 disabled:pointer-events-none" aria-label={`Cambiar ${label.toLowerCase()}`}>
            {display}
          </button>
        </PopoverTrigger>
        <PopoverContent className="p-0">
          <OptionList
            options={options}
            selected={value}
            multi={multi}
            onChange={(v) => {
              onChange(multi ? v : v.slice(-1));
              if (!multi) setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

export function LeadDrawer({ leadId, onClose, onNavigate }: { leadId: number | null; onClose: () => void; onNavigate: (dir: 1 | -1) => void }) {
  return (
    <AnimatePresence>
      {leadId != null && (
        <>
          <motion.div key="ov" className="fixed inset-0 z-30 bg-black/30 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={motionMenu} onClick={onClose} />
          <motion.aside
            key="drawer"
            role="dialog"
            aria-modal="false"
            aria-label="Ficha del lead"
            initial={{ x: 32, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 32, opacity: 0 }}
            transition={motionEnter}
            className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-border bg-surface shadow-lg sm:w-[560px] lg:bottom-2 lg:right-2 lg:top-2 lg:rounded-2xl lg:border"
          >
            <DrawerBody key={leadId} leadId={leadId} onClose={onClose} onNavigate={onNavigate} />
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function DrawerBody({ leadId, onClose, onNavigate }: { leadId: number; onClose: () => void; onNavigate: (dir: 1 | -1) => void }) {
  const qc = useQueryClient();
  const canEdit = useCanEdit();
  const { data: facets } = useFacets();
  const { data, isLoading, error } = useQuery({ queryKey: ["lead", leadId], queryFn: () => api<LeadDetail>(`/api/leads/${leadId}`) });
  const [lostFor, setLostFor] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input,textarea,[contenteditable]");
      // Con el formulario de edición abierto, Esc cierra solo el formulario
      if (editing) return;
      if (e.key === "Escape" && !document.querySelector("[data-radix-popper-content-wrapper]")) onClose();
      if (!typing && (e.key === "ArrowDown" || e.key === "j") && e.altKey) onNavigate(1);
      if (!typing && (e.key === "ArrowUp" || e.key === "k") && e.altKey) onNavigate(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onNavigate, editing]);

  const patch = useMutation({
    mutationFn: (p: Record<string, unknown>) => api(`/api/leads/${leadId}`, { method: "PATCH", json: p }),
    onMutate: async (p) => {
      await qc.cancelQueries({ queryKey: ["lead", leadId] });
      const prev = qc.getQueryData<LeadDetail>(["lead", leadId]);
      if (prev) {
        const tags = p.tag_ids ? (facets?.tags ?? []).filter((t) => (p.tag_ids as number[]).includes(Number(t.value))).map((t) => ({ id: Number(t.value), name: t.label, color: t.color ?? "#888" })) : prev.tags;
        qc.setQueryData<LeadDetail>(["lead", leadId], { ...prev, lead: { ...prev.lead, ...p }, tags });
      }
      return { prev };
    },
    onError: (e: Error, _p, ctx) => {
      if (ctx?.prev) qc.setQueryData(["lead", leadId], ctx.prev);
      toast.error(e.message);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["lead", leadId] });
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["board"] });
      qc.invalidateQueries({ queryKey: ["board-summary"] });
    },
  });

  if (error) return <div className="p-6 text-[13px] text-danger">{(error as Error).message}</div>;

  const l = data?.lead;
  const stages = facets?.stage_id ?? [];
  const users = facets?.assigned_to ?? [];
  const stage = stages.find((s) => Number(s.value) === l?.stage_id);
  const user = users.find((u) => Number(u.value) === l?.assigned_to);
  const priority = PRIORITIES.find((p) => p.value === l?.priority);
  const stageName = (id: unknown) => stages.find((s) => Number(s.value) === Number(id))?.label ?? "—";
  const dnc = !!l?.do_not_contact;

  const setStage = (v: string) => {
    if (v === NONE) return patch.mutate({ stage_id: null });
    const s = stages.find((x) => x.value === v) as { kind?: string } | undefined;
    if (s?.kind === "lost") return setLostFor(Number(v));
    if (dnc) return toast.error("Lead marcado «No contactar»: no se puede mover al pipeline");
    patch.mutate({ stage_id: Number(v), lost_reason: null });
  };

  return (
    <>
      {/* Cabecera */}
      <div className="flex items-start gap-3 border-b border-border px-6 pb-5 pt-5">
        <motion.span
          layoutId={`lead-avatar-${leadId}`}
          transition={motionEnter}
          className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-surface-3 font-mono text-[14px] text-fg-muted"
        >
          {l ? initials(l.nombre) : ""}
        </motion.span>
        <div className="min-w-0 flex-1">
          {l ? (
            <>
              <h2 className="truncate text-[18px] font-medium">{l.nombre}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-fg-muted">
                <span>{l.categoria_label}</span>
                <span className="text-fg-subtle">·</span>
                <span>{[l.ciudad, l.provincia].filter(Boolean).join(", ")}</span>
                <LeadTypeBadge type={l.tipo_lead} />
                {dnc && (
                  <Badge color="#e5484d">
                    <Ban className="size-3" /> No contactar
                  </Badge>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-2 pt-1">
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-3 w-40" />
            </div>
          )}
        </div>
        {l && <ScoreBadge score={l.score} size="lg" />}
        <div className="flex flex-col gap-0.5">
          <Tooltip content="Cerrar" shortcut="Esc">
            <Button variant="ghost" size="icon-xs" onClick={onClose} aria-label="Cerrar ficha">
              <X />
            </Button>
          </Tooltip>
          <Tooltip content="Anterior" shortcut="Alt ↑">
            <Button variant="ghost" size="icon-xs" onClick={() => onNavigate(-1)} aria-label="Lead anterior">
              <ChevronUp />
            </Button>
          </Tooltip>
          <Tooltip content="Siguiente" shortcut="Alt ↓">
            <Button variant="ghost" size="icon-xs" onClick={() => onNavigate(1)} aria-label="Lead siguiente">
              <ChevronDown />
            </Button>
          </Tooltip>
        </div>
      </div>

      {/* Acciones rápidas */}
      {l && (
        <div className="flex flex-wrap gap-2 border-b border-border px-6 py-3">
          <Button size="sm" variant="primary" asChild disabled={!l.telefono_e164 || dnc}>
            <a href={l.telefono_e164 && !dnc ? `tel:${l.telefono_e164}` : undefined} aria-disabled={!l.telefono_e164 || dnc} className={cn((!l.telefono_e164 || dnc) && "pointer-events-none opacity-50")}>
              <Phone /> Llamar
            </a>
          </Button>
          <Button size="sm" asChild>
            <a href={l.email && !dnc ? `mailto:${l.email}` : undefined} aria-disabled={!l.email || dnc} className={cn((!l.email || dnc) && "pointer-events-none opacity-50")}>
              <Mail /> Email
            </a>
          </Button>
          {l.web && (
            <Button size="sm" asChild>
              <a href={l.web} target="_blank" rel="noreferrer">
                <Globe /> Web
              </a>
            </Button>
          )}
          {l.facebook_url && (
            <Button size="icon-sm" asChild aria-label="Abrir Facebook">
              <a href={l.facebook_url} target="_blank" rel="noreferrer">
                <Facebook />
              </a>
            </Button>
          )}
          {l.instagram_url && (
            <Button size="icon-sm" asChild aria-label="Abrir Instagram">
              <a href={l.instagram_url} target="_blank" rel="noreferrer">
                <Instagram />
              </a>
            </Button>
          )}
          {canEdit && (
            <Button size="sm" className="ml-auto" onClick={() => setEditing(true)}>
              <Pencil /> Editar datos
            </Button>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1 divide-y divide-border overflow-y-auto scrollbar-thin">
        {isLoading || !l ? (
          <div className="space-y-3 p-6">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-5 w-full" />
            ))}
          </div>
        ) : (
          <>
            <Section title="Seguimiento">
              <PickerField
                label="Estado"
                disabled={!canEdit}
                display={stage ? <StagePill name={stage.label} color={stage.color ?? "#888"} /> : <span className="text-fg-subtle">Sin contactar</span>}
                options={[{ value: NONE, label: "Sin contactar (fuera del pipeline)", color: "#8e8c99" }, ...stages.map((s) => ({ value: s.value, label: s.label, color: s.color }))]}
                value={[l.stage_id == null ? NONE : String(l.stage_id)]}
                onChange={(v) => v[0] && setStage(v[0])}
              />
              {l.lost_reason && <Field label="Motivo pérdida">{l.lost_reason}</Field>}
              <PickerField
                label="Vendedor"
                disabled={!canEdit}
                display={user ? <><Avatar name={user.label} color={user.color} size={20} /> {user.label}</> : <span className="text-fg-subtle">Sin asignar</span>}
                options={[{ value: NONE, label: "Sin asignar" }, ...users.map((u) => ({ value: u.value, label: u.label, color: u.color }))]}
                value={[l.assigned_to == null ? NONE : String(l.assigned_to)]}
                onChange={(v) => patch.mutate({ assigned_to: v[0] === NONE || !v[0] ? null : Number(v[0]) })}
              />
              <PickerField
                label="Prioridad"
                disabled={!canEdit}
                display={priority ? <><Dot color={priority.color} /> {priority.label}</> : <span className="text-fg-subtle">—</span>}
                options={[{ value: NONE, label: "Sin prioridad" }, ...PRIORITIES]}
                value={[l.priority ?? NONE]}
                onChange={(v) => patch.mutate({ priority: v[0] === NONE ? null : v[0] })}
              />
              <div className="grid grid-cols-[112px_1fr] items-center gap-2 py-0.5 text-[13px]">
                <label htmlFor="next-fu" className="text-fg-subtle">Próximo seguim.</label>
                <Input
                  id="next-fu"
                  type="date"
                  disabled={!canEdit}
                  className="h-7 w-44 border-transparent bg-transparent shadow-none hover:border-border"
                  value={l.next_follow_up_at ? String(l.next_follow_up_at).slice(0, 10) : ""}
                  onChange={(e) => patch.mutate({ next_follow_up_at: e.target.value ? new Date(`${e.target.value}T09:00:00`).toISOString() : null })}
                />
              </div>
              <div className="grid grid-cols-[112px_1fr] items-center gap-2 py-0.5 text-[13px]">
                <label htmlFor="deal" className="text-fg-subtle">Valor ({COUNTRY_META[l.pais]?.currency ?? "CAD"})</label>
                <Input
                  id="deal"
                  type="number"
                  min={0}
                  step={50}
                  disabled={!canEdit}
                  placeholder="0"
                  className="h-7 w-44 border-transparent bg-transparent shadow-none hover:border-border"
                  defaultValue={l.deal_value ?? ""}
                  onBlur={(e) => {
                    const v = e.target.value === "" ? null : Number(e.target.value);
                    if (v !== (l.deal_value == null ? null : Number(l.deal_value))) patch.mutate({ deal_value: v });
                  }}
                />
              </div>
              <PickerField
                label="Etiquetas"
                multi
                disabled={!canEdit}
                display={data.tags.length ? <span className="flex flex-wrap gap-1">{data.tags.map((t) => <Badge key={t.id} color={t.color}>{t.name}</Badge>)}</span> : <span className="text-fg-subtle">Añadir etiqueta</span>}
                options={(facets?.tags ?? []).map((t) => ({ value: t.value, label: t.label, color: t.color }))}
                value={data.tags.map((t) => String(t.id))}
                onChange={(v) => patch.mutate({ tag_ids: v.map(Number) })}
              />
              <Field label="Último contacto">{l.last_contact_at ? relativeTime(l.last_contact_at) : null}</Field>
            </Section>

            <Section title={`Cumplimiento ${COUNTRY_META[l.pais]?.contactLaw ?? "CASL"}`} right={<ShieldCheck className="size-3.5 text-fg-subtle" />}>
              {COUNTRY_META[l.pais]?.contactNote && <p className="pb-1 text-[12px] text-fg-muted">{COUNTRY_META[l.pais]!.contactNote}</p>}
              <PickerField
                label="Consentimiento"
                disabled={!canEdit}
                display={CONSENT.find((c) => c.value === l.consent)?.label.split(" (")[0]}
                options={CONSENT}
                value={[l.consent]}
                onChange={(v) => v[0] && patch.mutate({ consent: v[0] })}
              />
              <div className="grid grid-cols-[112px_1fr] items-center gap-2 py-1 text-[13px]">
                <label htmlFor="dnc" className="text-fg-subtle">No contactar</label>
                <div className="flex items-center gap-2">
                  <Switch id="dnc" checked={dnc} disabled={!canEdit} onCheckedChange={(v) => patch.mutate({ do_not_contact: v })} />
                  <span className="text-[12px] text-fg-muted">{dnc ? "Bloqueado para cualquier acción de contacto" : "Permitido"}</span>
                </div>
              </div>
            </Section>

            <Section title="Diagnóstico">
              <Diagnosis tipoLead={l.tipo_lead} problemas={l.problemas} rastreadoresSinAviso={l.rastreadores_sin_aviso} tiempoCarga={l.tiempo_carga} provincia={l.provincia} pais={l.pais} idioma={l.idioma_web} />
              {l.rastreadores.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[13px]">
                  <span className="text-fg-subtle">Rastreadores detectados:</span>
                  {l.rastreadores.map((r) => (
                    <Badge key={r} className={cn(l.rastreadores_sin_aviso.includes(r) && "text-fg")}>{r}{l.rastreadores_sin_aviso.includes(r) && " · sin aviso"}</Badge>
                  ))}
                </div>
              )}
            </Section>

            <Section title="Contacto">
              <Field label="Email" copy={l.email}>{l.email && <a className="text-accent hover:underline" href={`mailto:${l.email}`}>{l.email}</a>}</Field>
              {l.otros_emails.length > 0 && <Field label="Otros emails" copy={l.otros_emails.join(", ")}>{l.otros_emails.join(", ")}</Field>}
              <Field label="Teléfono" copy={l.telefono_e164}>
                {l.telefono_e164 && (
                  <a className="tabular text-accent hover:underline" href={`tel:${l.telefono_e164}`}>
                    {formatPhone(l.telefono_e164)}
                    {l.telefono_ext && ` ext. ${l.telefono_ext}`}
                  </a>
                )}
              </Field>
              {l.telefonos_extra.length > 0 && <Field label="Otros teléfonos" copy={l.telefonos_extra.join(", ")}>{l.telefonos_extra.map(formatPhone).join(", ")}</Field>}
              <Field label="Web" copy={l.web}>{l.web && <a className="inline-flex items-center gap-1 text-accent hover:underline" href={l.web} target="_blank" rel="noreferrer">{l.web.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")} <ExternalLink className="size-3" /></a>}</Field>
              <Field label="Facebook" copy={l.facebook_url}>{l.facebook_url && <a className="truncate text-accent hover:underline" href={l.facebook_url} target="_blank" rel="noreferrer">{l.facebook_url.replace("https://www.facebook.com/", "")}</a>}</Field>
              <Field label="Instagram" copy={l.instagram_url}>{l.instagram_url && <a className="text-accent hover:underline" href={l.instagram_url} target="_blank" rel="noreferrer">@{l.instagram_url.replace("https://www.instagram.com/", "").replace(/\/$/, "")}</a>}</Field>
              <Field label="Idioma web">{l.idioma_web ? IDIOMA_LABEL[l.idioma_web] ?? l.idioma_web : null}</Field>
            </Section>

            <Section title="Ubicación">
              <Field label="Dirección" copy={[l.direccion, l.ciudad, l.provincia, l.postal].filter(Boolean).join(", ")}>{l.direccion}</Field>
              <Field label="Ciudad">
                {l.ciudad && (
                  <span>
                    {l.ciudad}
                    {l.ciudad_origen && l.ciudad_origen !== "original" && <span className="ml-1.5 text-[11px] text-fg-subtle">({CITY_SOURCE_LABEL[l.ciudad_origen]?.toLowerCase()})</span>}
                  </span>
                )}
              </Field>
              <Field label={COUNTRY_META[l.pais]?.region ?? "Provincia"}>{l.region}</Field>
              <Field label="País">{COUNTRY_META[l.pais]?.name ?? l.pais}</Field>
              <Field label="Código postal" copy={l.postal}>{l.postal ?? l.postal_raw}</Field>
              <div className="mt-2">
                <MiniMap lat={l.lat} lon={l.lon} label={l.nombre} />
              </div>
            </Section>

            {data.duplicates.length > 0 && (
              <Section title="Duplicados probables">
                <ul className="space-y-1">
                  {data.duplicates.map((d) => (
                    <li key={d.id}>
                      <Link href={`?lead=${d.id}`} scroll={false} className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-2 text-[13px] hover:bg-surface-2">
                        <span className="min-w-0 flex-1 truncate font-medium">{d.nombre}</span>
                        <span className="text-[11px] text-fg-subtle">{[d.ciudad, d.provincia].filter(Boolean).join(", ")}</span>
                        <Badge color="#ffb224">{DUP_REASON[d.reason] ?? d.reason}</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <Section title="Actividad">
              <ActivityPanel leadId={leadId} activities={data.activities} canEdit={canEdit} doNotContact={dnc} stageName={stageName} />
            </Section>

            <Section title="Origen">
              <Field label="Fuente">
                {l.fuente.startsWith("OSM ") ? (
                  <a className="inline-flex items-center gap-1 text-accent hover:underline" href={`https://www.openstreetmap.org/${l.fuente.slice(4)}`} target="_blank" rel="noreferrer">
                    {l.fuente} <ExternalLink className="size-3" />
                  </a>
                ) : (
                  l.fuente
                )}
              </Field>
              <Field label="Categoría OSM">{l.categoria_raw}</Field>
            </Section>
          </>
        )}
      </div>

      {editing && l && <EditLeadDialog lead={l} onClose={() => setEditing(false)} />}
      <LostReasonDialog
        open={lostFor != null}
        onCancel={() => setLostFor(null)}
        onConfirm={(reason) => {
          patch.mutate({ stage_id: lostFor, lost_reason: reason });
          setLostFor(null);
        }}
      />
    </>
  );
}

export function LostReasonDialog({ open, onCancel, onConfirm }: { open: boolean; onCancel: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [other, setOther] = useState("");
  useEffect(() => {
    if (open) {
      setReason(null);
      setOther("");
    }
  }, [open]);
  const final = reason === "Otro" ? other.trim() || "Otro" : reason;
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onCancel()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-surface p-6 shadow-lg animate-pop">
          <Dialog.Title className="text-[16px] font-medium">Motivo de la pérdida</Dialog.Title>
          <Dialog.Description className="mt-1 text-[14px] text-fg-muted">Se usa en la analítica del pipeline</Dialog.Description>
          <div className="mt-4 grid grid-cols-2 gap-1.5">
            {LOST_REASONS.map((r) => (
              <button key={r} onClick={() => setReason(r)} className={cn("h-9 rounded-lg border px-3 text-left text-[13px] transition-colors", reason === r ? "border-accent bg-accent-soft text-accent-soft-fg" : "border-border hover:bg-surface-2")}>
                {r}
              </button>
            ))}
          </div>
          {reason === "Otro" && <Input autoFocus className="mt-2" placeholder="Describe el motivo" value={other} onChange={(e) => setOther(e.target.value)} />}
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={onCancel}>Cancelar</Button>
            <Button variant="primary" disabled={!final} onClick={() => final && onConfirm(final)}>
              Marcar como perdido
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
