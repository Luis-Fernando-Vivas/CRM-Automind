"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRightLeft, CalendarCheck, Info, Mail, MapPin, MessageSquare, Phone, StickyNote, UserRound } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Avatar, Textarea } from "@/components/ui/primitives";
import { motionFast } from "@/lib/motion";
import { api, cn, relativeTime } from "@/lib/utils";
import { type UserLite, useUsers } from "./use-leads";

export interface ActivityRow {
  id: number;
  type: string;
  outcome: string | null;
  body: string | null;
  mentions: number[];
  meta: Record<string, unknown>;
  created_at: string;
  user_id: number | null;
  user_name: string | null;
  user_color: string | null;
}

const TYPE_META: Record<string, { label: string; icon: typeof Phone; color: string }> = {
  nota: { label: "Nota", icon: StickyNote, color: "#8e8c99" },
  llamada: { label: "Llamada", icon: Phone, color: "#30a46c" },
  email: { label: "Email", icon: Mail, color: "#3e63dd" },
  reunion: { label: "Reunión", icon: CalendarCheck, color: "#8e4ec6" },
  visita: { label: "Visita", icon: MapPin, color: "#f76b15" },
  mensaje: { label: "Mensaje", icon: MessageSquare, color: "#0090ff" },
  cambio_estado: { label: "Cambio de estado", icon: ArrowRightLeft, color: "#6a4cf5" },
  asignacion: { label: "Asignación", icon: UserRound, color: "#12a594" },
  sistema: { label: "Sistema", icon: Info, color: "#8e8c99" },
};

const OUTCOMES: Record<string, string[]> = {
  llamada: ["Contestó", "No contesta", "Buzón de voz", "Número erróneo", "Pidió que llamemos luego"],
  email: ["Enviado", "Respondió", "Rebotado"],
  reunion: ["Realizada", "Cancelada", "Reprogramada"],
  visita: ["Realizada", "Cerrado", "Sin responsable"],
  mensaje: ["Enviado", "Respondió"],
};

const COMPOSER_TYPES = ["nota", "llamada", "email", "reunion", "visita", "mensaje"] as const;

/** Renderiza el texto resaltando las @menciones de usuarios reales. */
function BodyWithMentions({ body, users }: { body: string; users: UserLite[] }) {
  const names = users.map((u) => u.name).sort((a, b) => b.length - a.length);
  if (!names.length) return <>{body}</>;
  const re = new RegExp(`(@(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}))`, "g");
  return (
    <>
      {body.split(re).map((part, i) =>
        part.startsWith("@") && names.includes(part.slice(1)) ? (
          <span key={i} className="rounded bg-accent-soft px-1 font-medium text-accent-soft-fg">
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function describe(a: ActivityRow, stageName: (id: unknown) => string, userName: (id: unknown) => string): string {
  if (a.type === "cambio_estado") {
    const to = a.meta.to == null ? "Sin contactar" : stageName(a.meta.to);
    const reason = a.meta.reason ? ` · motivo: ${String(a.meta.reason)}` : "";
    return `movió el lead a «${to}»${a.meta.bulk ? " (acción masiva)" : ""}${reason}`;
  }
  if (a.type === "asignacion") return a.meta.to == null && a.meta.assigned_to == null ? "quitó el vendedor asignado" : `asignó a ${userName(a.meta.to ?? a.meta.assigned_to)}`;
  if (a.type === "nota") return "añadió una nota";
  if (a.type === "sistema") return a.body ?? "";
  return `registró ${TYPE_META[a.type]?.label.toLowerCase() ?? a.type}${a.outcome ? ` · ${a.outcome}` : ""}`;
}

export function ActivityPanel({
  leadId,
  activities,
  canEdit,
  doNotContact,
  stageName,
}: {
  leadId: number;
  activities: ActivityRow[];
  canEdit: boolean;
  doNotContact: boolean;
  stageName: (id: unknown) => string;
}) {
  const qc = useQueryClient();
  const { data: users = [] } = useUsers();
  const [type, setType] = useState<(typeof COMPOSER_TYPES)[number]>("nota");
  const [outcome, setOutcome] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIdx, setMentionIdx] = useState(0);
  const ta = useRef<HTMLTextAreaElement>(null);

  const userName = (id: unknown) => users.find((u) => u.id === Number(id))?.name ?? "alguien";
  const matches = useMemo(
    () => (mentionQuery == null ? [] : users.filter((u) => u.name.toLowerCase().includes(mentionQuery.toLowerCase())).slice(0, 6)),
    [mentionQuery, users],
  );

  const add = useMutation({
    mutationFn: () => {
      const mentions = users.filter((u) => body.includes(`@${u.name}`)).map((u) => u.id);
      return api(`/api/leads/${leadId}/activities`, { method: "POST", json: { type, outcome, body: body.trim() || null, mentions } });
    },
    onSuccess: () => {
      setBody("");
      setOutcome(null);
      qc.invalidateQueries({ queryKey: ["lead", leadId] });
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["board"] });
      qc.invalidateQueries({ queryKey: ["board-summary"] });
      toast.success(type === "nota" ? "Nota añadida" : "Contacto registrado · último contacto actualizado");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const onBodyChange = (v: string) => {
    setBody(v);
    const caret = ta.current?.selectionStart ?? v.length;
    const m = v.slice(0, caret).match(/@([\p{L}\p{N} ]{0,20})$/u);
    setMentionQuery(m ? (m[1] ?? "") : null);
    setMentionIdx(0);
  };

  const insertMention = (u: UserLite) => {
    const caret = ta.current?.selectionStart ?? body.length;
    const before = body.slice(0, caret).replace(/@([\p{L}\p{N} ]{0,20})$/u, `@${u.name} `);
    const next = before + body.slice(caret);
    setBody(next);
    setMentionQuery(null);
    requestAnimationFrame(() => {
      ta.current?.focus();
      ta.current?.setSelectionRange(before.length, before.length);
    });
  };

  const isContact = type !== "nota";
  const blocked = isContact && doNotContact;
  const canSubmit = !add.isPending && !blocked && (type === "nota" ? body.trim().length > 0 : true);

  return (
    <div className="space-y-3">
      {canEdit && (
        <div className="rounded-xl border border-border bg-surface shadow-sm focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
          <div className="flex gap-0.5 overflow-x-auto border-b border-border p-1 scrollbar-thin" role="tablist" aria-label="Tipo de actividad">
            {COMPOSER_TYPES.map((t) => {
              const M = TYPE_META[t]!;
              return (
                <button
                  key={t}
                  role="tab"
                  aria-selected={type === t}
                  onClick={() => (setType(t), setOutcome(null))}
                  className={cn("flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium transition-colors", type === t ? "bg-surface-2 text-fg" : "text-fg-muted hover:text-fg")}
                >
                  <M.icon className="size-3.5" />
                  {M.label}
                </button>
              );
            })}
          </div>
          {OUTCOMES[type] && (
            <div className="flex flex-wrap gap-1 px-2 pt-2">
              {OUTCOMES[type]!.map((o) => (
                <button
                  key={o}
                  onClick={() => setOutcome(outcome === o ? null : o)}
                  className={cn("h-6 rounded-full border px-2.5 text-[11px] transition-colors", outcome === o ? "border-accent bg-accent-soft text-accent-soft-fg" : "border-border text-fg-muted hover:border-border-strong")}
                >
                  {o}
                </button>
              ))}
            </div>
          )}
          <div className="relative">
            <Textarea
              ref={ta}
              value={body}
              onChange={(e) => onBodyChange(e.target.value)}
              onKeyDown={(e) => {
                if (matches.length && mentionQuery != null) {
                  if (e.key === "ArrowDown") return e.preventDefault(), setMentionIdx((i) => Math.min(matches.length - 1, i + 1));
                  if (e.key === "ArrowUp") return e.preventDefault(), setMentionIdx((i) => Math.max(0, i - 1));
                  if (e.key === "Enter" || e.key === "Tab") return e.preventDefault(), insertMention(matches[mentionIdx]!);
                  if (e.key === "Escape") return setMentionQuery(null);
                }
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canSubmit) add.mutate();
              }}
              rows={3}
              placeholder={type === "nota" ? "Escribe una nota… usa @ para mencionar" : "Detalles del contacto (opcional)… usa @ para mencionar"}
              aria-label="Texto de la actividad"
              className="border-0 bg-transparent shadow-none focus:ring-0"
            />
            <AnimatePresence>
              {mentionQuery != null && matches.length > 0 && (
                <motion.ul
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={motionFast}
                  role="listbox"
                  className="absolute left-2 top-full z-20 mt-1 w-56 rounded-lg border border-border bg-surface p-1 shadow-lg"
                >
                  {matches.map((u, i) => (
                    <li key={u.id}>
                      <button
                        role="option"
                        aria-selected={i === mentionIdx}
                        onMouseDown={(e) => (e.preventDefault(), insertMention(u))}
                        className={cn("flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px]", i === mentionIdx && "bg-surface-2")}
                      >
                        <Avatar name={u.name} color={u.avatar_color} size={20} />
                        {u.name}
                      </button>
                    </li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border px-2 py-1.5">
            <span className="text-[11px] text-fg-subtle">{blocked ? "Bloqueado: lead marcado «No contactar»" : isContact ? "Actualiza la fecha de último contacto" : "Ctrl + Enter para guardar"}</span>
            <Button variant="primary" size="sm" disabled={!canSubmit} onClick={() => add.mutate()}>
              {type === "nota" ? "Añadir nota" : "Registrar"}
            </Button>
          </div>
        </div>
      )}

      {activities.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-[12px] text-fg-subtle">Sin actividad todavía. Registra la primera llamada o nota.</p>
      ) : (
        <ol className="relative space-y-0.5 pl-1">
          <span aria-hidden className="absolute bottom-3 left-[15px] top-3 w-px bg-border" />
          {activities.map((a, i) => {
            const M = TYPE_META[a.type] ?? TYPE_META.sistema!;
            return (
              <motion.li key={a.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...motionFast, delay: Math.min(i, 6) * 0.04 }} className="relative flex gap-3 py-1.5">
                <span className="relative z-10 mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-fg-muted">
                  <M.icon className="size-3" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] text-fg-muted">
                    <span className="font-medium text-fg">{a.user_name ?? "Sistema"}</span> {describe(a, stageName, userName)}
                    <span className="ml-1.5 text-fg-subtle" title={new Date(a.created_at).toLocaleString("es-ES")}>
                      · {relativeTime(a.created_at)}
                    </span>
                  </p>
                  {a.body && a.type !== "sistema" && (
                    <div className="mt-1 whitespace-pre-wrap rounded-lg bg-surface-2 px-2.5 py-1.5 text-[13px] text-fg">
                      <BodyWithMentions body={a.body} users={users} />
                    </div>
                  )}
                </div>
              </motion.li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
