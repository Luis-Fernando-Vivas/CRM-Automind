"use client";

import { useCountry } from "@/components/app/country-context";
import { placeLabel } from "@/lib/country";
import { CalendarCheck2, CalendarClock } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { ScoreBadge, StagePill } from "@/components/leads/cells";
import { Button } from "@/components/ui/button";
import { Avatar, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { daysSinceContact, dueState, followUpIn, formatDue } from "./follow-up";
import type { UserMini } from "./lead-card";
import { QuickLog } from "./quick-log";
import type { BoardLead, BoardStage } from "./use-board";

function Group({
  title,
  leads,
  stages,
  users,
  canEdit,
  onOpen,
  onReschedule,
  tone,
}: {
  title: string;
  leads: BoardLead[];
  stages: BoardStage[];
  users: Map<number, UserMini>;
  canEdit: boolean;
  onOpen: (id: number) => void;
  onReschedule: (id: number, iso: string) => void;
  tone?: "danger";
}) {
  const { pais: scope } = useCountry();
  if (!leads.length) return null;
  return (
    <section>
      <h2 className="mb-2 flex items-center gap-2 text-[14px]">
        <span className={cn(tone === "danger" ? "text-danger" : "text-fg")}>{title}</span>
        <span className="font-mono text-[12px] text-fg-subtle">{leads.length}</span>
      </h2>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
        {leads.map((l) => {
          const stage = stages.find((s) => s.id === l.stage_id);
          const u = l.assigned_to != null ? users.get(l.assigned_to) : undefined;
          const since = daysSinceContact(l.last_contact_at);
          return (
            <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <button onClick={() => onOpen(l.id)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-[14px] text-fg hover:underline">{l.nombre}</span>
                <span className="block truncate text-[12px] text-fg-muted">
                  {l.categoria_label} · {placeLabel(l, scope)}
                  {l.telefono_e164 && ` · ${l.telefono_e164}`}
                </span>
              </button>
              {stage && <StagePill name={stage.name} color={stage.color} />}
              <span className={cn("w-24 text-[12px]", tone === "danger" ? "text-danger" : "text-fg-muted")}>{formatDue(l.next_follow_up_at)}</span>
              <span className="hidden w-36 whitespace-nowrap font-mono text-[12px] text-fg-subtle md:inline">{since == null ? "sin contacto" : `${since} d sin contacto`}</span>
              <span className="hidden w-32 items-center gap-1.5 truncate text-[12px] text-fg-muted lg:flex">
                {u ? (
                  <>
                    <Avatar name={u.name} color={u.avatar_color} size={18} /> {u.name}
                  </>
                ) : (
                  "Sin asignar"
                )}
              </span>
              <ScoreBadge score={l.score} />
              {canEdit && (
                <span className="flex items-center gap-1">
                  <QuickLog
                    leadId={l.id}
                    leadName={l.nombre}
                    doNotContact={l.do_not_contact}
                    trigger={
                      <Button size="sm" variant="secondary">
                        Registrar
                      </Button>
                    }
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon-sm" variant="ghost" aria-label={`Posponer ${l.nombre}`} title="Posponer">
                        <CalendarClock />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {[
                        ["Mañana", 1],
                        ["En 3 días", 3],
                        ["En 1 semana", 7],
                      ].map(([label, n]) => (
                        <DropdownMenuItem key={label} onSelect={() => onReschedule(l.id, followUpIn(n as number))}>
                          {label}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Bandeja "Hoy": lo vencido primero, después lo que toca hoy. Solo etapas abiertas y leads contactables. */
export function TodayInbox({
  leads,
  stages,
  users,
  canEdit,
  onOpen,
  onReschedule,
}: {
  leads: BoardLead[];
  stages: BoardStage[];
  users: UserMini[];
  canEdit: boolean;
  onOpen: (id: number) => void;
  onReschedule: (id: number, iso: string) => void;
}) {
  const open = new Set(stages.filter((s) => s.kind === "open").map((s) => s.id));
  const active = leads.filter((l) => open.has(l.stage_id) && !l.do_not_contact);
  const byDate = (a: BoardLead, b: BoardLead) => new Date(a.next_follow_up_at!).getTime() - new Date(b.next_follow_up_at!).getTime() || b.score - a.score;
  const overdue = active.filter((l) => dueState(l.next_follow_up_at) === "overdue").sort(byDate);
  const today = active.filter((l) => dueState(l.next_follow_up_at) === "today").sort(byDate);
  const usersById = new Map(users.map((u) => [u.id, u]));

  if (!overdue.length && !today.length) {
    return (
      <EmptyState
        icon={<CalendarCheck2 />}
        title="Nada pendiente para hoy"
        description="No hay seguimientos vencidos ni programados para hoy. Los próximos aparecen en el calendario"
      />
    );
  }
  return (
    <div className="h-full overflow-y-auto px-4 pb-8 pt-4 scrollbar-thin md:px-6">
      <div className="mx-auto max-w-6xl space-y-8">
        <Group title="Vencidos" tone="danger" leads={overdue} stages={stages} users={usersById} canEdit={canEdit} onOpen={onOpen} onReschedule={onReschedule} />
        <Group title="Para hoy" leads={today} stages={stages} users={usersById} canEdit={canEdit} onOpen={onOpen} onReschedule={onReschedule} />
      </div>
    </div>
  );
}
