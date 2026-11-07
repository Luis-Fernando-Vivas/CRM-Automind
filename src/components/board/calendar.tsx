"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { addDays, dueState, startOfDay } from "./follow-up";
import type { BoardLead, BoardStage } from "./use-board";

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const monthFmt = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" });
const dayLabel = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long" });
const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Calendario mensual de próximos seguimientos. Lunes como primer día de la semana. */
export function FollowUpCalendar({ leads, stages, onOpen }: { leads: BoardLead[]; stages: BoardStage[]; onOpen: (id: number) => void }) {
  const [cursor, setCursor] = useState(() => {
    const d = startOfDay();
    d.setDate(1);
    return d;
  });
  const stageColor = useMemo(() => new Map(stages.map((s) => [s.id, s.color])), [stages]);
  const openStages = useMemo(() => new Set(stages.filter((s) => s.kind === "open").map((s) => s.id)), [stages]);

  const byDay = useMemo(() => {
    const m = new Map<string, BoardLead[]>();
    for (const l of leads) {
      if (!l.next_follow_up_at || !openStages.has(l.stage_id)) continue;
      const k = key(new Date(l.next_follow_up_at));
      m.set(k, [...(m.get(k) ?? []), l]);
    }
    return m;
  }, [leads, openStages]);

  const first = new Date(cursor);
  const offset = (first.getDay() + 6) % 7; // lunes = 0
  const gridStart = addDays(first, -offset);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const today = key(startOfDay());
  const unscheduled = leads.filter((l) => !l.next_follow_up_at && openStages.has(l.stage_id)).length;

  const move = (n: number) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + n, 1));

  return (
    <div className="flex h-full flex-col px-4 pb-4 pt-4 md:px-6">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-[16px]">{monthFmt.format(cursor).replace(/^./, (c) => c.toUpperCase())}</h2>
        <div className="ml-2 flex items-center gap-1">
          <Button size="icon-sm" variant="ghost" onClick={() => move(-1)} aria-label="Mes anterior">
            <ChevronLeft />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setCursor(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
            Hoy
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={() => move(1)} aria-label="Mes siguiente">
            <ChevronRight />
          </Button>
        </div>
        {unscheduled > 0 && <span className="ml-auto text-[13px] text-fg-muted">{unscheduled} leads abiertos sin fecha de seguimiento</span>}
      </div>

      <div aria-label="Calendario de seguimientos" className="grid min-h-0 flex-1 grid-cols-7 grid-rows-[auto_repeat(6,minmax(0,1fr))] overflow-hidden rounded-xl border border-border bg-surface">
        {WEEKDAYS.map((w) => (
          <div key={w} aria-hidden className="border-b border-border px-2 py-2 text-[12px] text-fg-subtle">
            {w}
          </div>
        ))}
        {days.map((d, i) => {
          const k = key(d);
          const items = byDay.get(k) ?? [];
          const inMonth = d.getMonth() === cursor.getMonth();
          const isToday = k === today;
          return (
            <div key={k} role="group" aria-label={`${dayLabel.format(d)}: ${items.length ? `${items.length} seguimientos` : "sin seguimientos"}`} className={cn("min-h-0 overflow-hidden border-border p-1.5", i % 7 !== 6 && "border-r", i < 35 && "border-b", !inMonth && "bg-surface-2/50")}>
              <div className="mb-1 flex items-center justify-between px-1">
                <span className={cn("font-mono text-[12px]", isToday ? "flex size-5 items-center justify-center rounded-full bg-accent text-accent-fg" : inMonth ? "text-fg-muted" : "text-fg-subtle")}>{d.getDate()}</span>
                {items.length > 3 && <span className="font-mono text-[11px] text-fg-subtle">{items.length}</span>}
              </div>
              <ul className="space-y-0.5">
                {items.slice(0, 3).map((l) => {
                  const overdue = dueState(l.next_follow_up_at) === "overdue";
                  return (
                    <li key={l.id}>
                      <button
                        onClick={() => onOpen(l.id)}
                        className={cn("flex w-full items-center gap-1.5 truncate rounded-md px-1.5 py-0.5 text-left text-[12px] transition-colors hover:bg-surface-2", overdue ? "text-danger" : "text-fg")}
                        title={l.nombre}
                      >
                        <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: stageColor.get(l.stage_id) }} />
                        <span className="truncate">{l.nombre}</span>
                      </button>
                    </li>
                  );
                })}
                {items.length > 3 && <li className="px-1.5 text-[11px] text-fg-subtle">+{items.length - 3} más</li>}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
