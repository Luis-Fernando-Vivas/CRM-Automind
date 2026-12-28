"use client";

import { Ban, CalendarClock } from "lucide-react";
import { forwardRef, type HTMLAttributes, memo } from "react";
import { useCountry } from "@/components/app/country-context";
import { placeLabel } from "@/lib/country";
import { ScoreBadge } from "@/components/leads/cells";
import { Avatar, Tooltip } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { daysSinceContact, useMoneyFormat, dueState, formatDue, PRIORITIES } from "./follow-up";
import { QuickLog } from "./quick-log";
import type { BoardLead } from "./use-board";

export interface UserMini {
  id: number;
  name: string;
  avatar_color: string;
}

interface Props extends HTMLAttributes<HTMLDivElement> {
  lead: BoardLead;
  user?: UserMini;
  dragging?: boolean;
  overlay?: boolean;
  canEdit: boolean;
  onOpen?: (id: number) => void;
}

/** Tarjeta del tablero: nombre, lugar, categoría, score, responsable, días sin contacto y próximo seguimiento. */
export const LeadCard = memo(
  forwardRef<HTMLDivElement, Props>(function LeadCard({ lead, user, dragging, overlay, canEdit, onOpen, className, style, ...rest }, ref) {
    const money = useMoneyFormat();
    const { pais: scope } = useCountry();
    const due = dueState(lead.next_follow_up_at);
    const since = daysSinceContact(lead.last_contact_at);
    const priority = PRIORITIES.find((p) => p.value === lead.priority);
    const stale = since != null && since >= 14;

    // El contenedor exterior lleva la posición de arrastre; la tarjeta interactiva y el botón
    // de registro rápido son hermanos (evita controles interactivos anidados, WCAG 4.1.2).
    return (
      <div ref={ref} style={style} className="group/card relative">
      <div
        role="button"
        tabIndex={0}
        aria-label={`${lead.nombre}${due === "overdue" ? ", seguimiento vencido" : ""}`}
        onClick={() => onOpen?.(lead.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onOpen?.(lead.id);
        }}
        className={cn(
          "relative rounded-xl border bg-surface p-3 text-left shadow-sm outline-none transition-[box-shadow,border-color,opacity] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring",
          due === "overdue" ? "border-danger/60" : "border-border hover:border-border-strong",
          dragging && "opacity-40",
          overlay && "cursor-grabbing shadow-lg ring-1 ring-border-strong",
          className,
        )}
        {...rest}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[14px] text-fg">{lead.nombre}</span>
              {lead.do_not_contact && (
                <Tooltip content="Marcado como no contactar">
                  <Ban className="size-3.5 shrink-0 text-danger" aria-label="No contactar" />
                </Tooltip>
              )}
            </div>
            <div className="mt-0.5 truncate text-[12px] text-fg-muted">
              {lead.categoria_label} · {placeLabel(lead, scope)}
            </div>
          </div>
          <ScoreBadge score={lead.score} />
        </div>

        <div className="mt-3 flex items-center gap-3 whitespace-nowrap text-[12px]">
          <span
            className={cn("inline-flex items-center gap-1", due === "overdue" ? "text-danger" : due === "today" ? "text-accent" : due === "none" ? "text-fg-subtle" : "text-fg-muted")}
            title={lead.next_follow_up_at ? `Próximo seguimiento: ${new Date(lead.next_follow_up_at).toLocaleString("es-ES")}` : "Sin próximo seguimiento"}
          >
            <CalendarClock className="size-3.5" />
            {formatDue(lead.next_follow_up_at)}
          </span>
          <span className={cn("font-mono", stale ? "text-warning" : "text-fg-subtle")} title="Días desde el último contacto">
            {since == null ? "sin contacto" : since === 0 ? "contacto hoy" : `${since} d sin contacto`}
          </span>
        </div>

        <div className="mt-2 flex items-center gap-2 whitespace-nowrap text-[12px]">
          {user ? (
            <span className="flex min-w-0 items-center gap-1.5 text-fg-muted">
              <Avatar name={user.name} color={user.avatar_color} size={18} />
              <span className="truncate">{user.name}</span>
            </span>
          ) : (
            <span className="text-fg-subtle">Sin asignar</span>
          )}
          <span className="ml-auto flex items-center gap-2">
            {priority && (priority.value === "alta" || priority.value === "urgente") && (
              <span className="inline-flex items-center gap-1 text-fg-muted" title={`Prioridad ${priority.label.toLowerCase()}`}>
                <span className="size-1.5 rounded-full" style={{ backgroundColor: priority.color }} />
                {priority.label}
              </span>
            )}
            {lead.deal_value && Number(lead.deal_value) > 0 && <span className="tabular font-mono text-fg">{money.one(Number(lead.deal_value), lead.pais)}</span>}
            {canEdit && !overlay && <span aria-hidden className="w-6" />}
          </span>
        </div>
      </div>
      {canEdit && !overlay && (
        <span className="absolute bottom-2.5 right-2.5 opacity-0 transition-opacity group-hover/card:opacity-100 group-focus-within/card:opacity-100 [@media(hover:none)]:opacity-100">
          <QuickLog leadId={lead.id} leadName={lead.nombre} doNotContact={lead.do_not_contact} />
        </span>
      )}
      </div>
    );
  }),
);
