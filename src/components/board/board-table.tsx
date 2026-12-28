"use client";

import { ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";
import { ScoreBadge, StagePill } from "@/components/leads/cells";
import { OptionList } from "@/components/leads/option-list";
import { Avatar, Popover, PopoverContent, PopoverTrigger } from "@/components/ui/primitives";
import { NONE } from "@/lib/leads/filters";
import { cn, relativeTime } from "@/lib/utils";
import { useCountry } from "@/components/app/country-context";
import { hasAmount, type Pais, placeLabel, sumAmounts } from "@/lib/country";
import { CHANNELS, useMoneyFormat, dueState, formatDue, PRIORITIES } from "./follow-up";
import type { UserMini } from "./lead-card";
import type { BoardLead, BoardStage } from "./use-board";

type Patch = Partial<Pick<BoardLead, "assigned_to" | "priority" | "next_follow_up_at" | "deal_value" | "contact_channel">>;

function PickerCell({
  display,
  options,
  value,
  onChange,
  disabled,
  label,
}: {
  display: ReactNode;
  options: { value: string; label: string; color?: string }[];
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div role="cell" className="flex min-w-0">
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={disabled}>
        <button aria-label={label} className="flex h-full w-full min-w-0 items-center gap-1.5 px-3 text-left transition-colors hover:bg-surface-2 disabled:pointer-events-none">
          {display}
        </button>
      </PopoverTrigger>
      <PopoverContent className="p-0">
        <OptionList
          multi={false}
          options={options}
          selected={[value]}
          onChange={(v) => {
            if (v[0]) onChange(v[0]);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
    </div>
  );
}

const COLS = "grid-cols-[minmax(220px,2fr)_150px_160px_140px_104px_112px_104px_136px_64px]";

export function BoardTable({
  stages,
  leads,
  users,
  canEdit,
  onOpen,
  onPatch,
  onStageChange,
}: {
  stages: BoardStage[];
  leads: BoardLead[];
  users: UserMini[];
  canEdit: boolean;
  onOpen: (id: number) => void;
  onPatch: (id: number, patch: Patch) => void;
  onStageChange: (lead: BoardLead, stageId: number) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const money = useMoneyFormat();
  const { pais: scope } = useCountry();
  const usersById = new Map(users.map((u) => [u.id, u]));
  const toggle = (id: number) =>
    setCollapsed((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  return (
    <div className="h-full overflow-auto px-4 pb-8 pt-4 scrollbar-thin md:px-6">
      <div aria-label="Seguimiento en tabla" className="min-w-[1180px] space-y-6">
        {stages.map((stage) => {
          const rows = leads.filter((l) => l.stage_id === stage.id).sort((a, b) => (a.board_position ?? 0) - (b.board_position ?? 0));
          const total = sumAmounts(rows);
          const overdue = rows.filter((l) => dueState(l.next_follow_up_at) === "overdue").length;
          const isCollapsed = collapsed.has(stage.id);
          return (
            <div key={stage.id}>
              <button
                onClick={() => toggle(stage.id)}
                aria-expanded={!isCollapsed}
                className="mb-2 flex items-center gap-2 rounded-md px-1 py-1 text-left transition-colors hover:bg-surface-2"
              >
                <ChevronRight className={cn("size-4 text-fg-subtle transition-transform duration-150 ease-out", !isCollapsed && "rotate-90")} />
                <span className="text-[15px]" style={{ color: `color-mix(in oklab, ${stage.color} 75%, var(--fg))` }}>
                  {stage.name}
                </span>
                <span className="font-mono text-[12px] text-fg-subtle">{rows.length}</span>
              </button>

              {!isCollapsed && (
                <div role="table" aria-label={`${stage.name}: ${rows.length} leads`} className="overflow-hidden rounded-xl border border-border bg-surface" style={{ boxShadow: `inset 3px 0 0 ${stage.color}` }}>
                  <div role="row" className={cn("grid h-9 items-center border-b border-border text-[12px] text-fg-subtle", COLS)}>
                    {["Lead", "Estado", "Responsable", "Próximo seguim.", "Prioridad", "Valor", "Canal", "Último contacto", "Score"].map((h, i) => (
                      <div key={h} role="columnheader" className={cn("px-3", i === 5 && "text-right")}>
                        {h}
                      </div>
                    ))}
                  </div>

                  {rows.map((l) => {
                    const due = dueState(l.next_follow_up_at);
                    const u = l.assigned_to != null ? usersById.get(l.assigned_to) : undefined;
                    const p = PRIORITIES.find((x) => x.value === l.priority);
                    return (
                      <div key={l.id} role="row" className={cn("grid h-11 items-stretch border-b border-border text-[13px] last:border-b-0", COLS, due === "overdue" && "bg-danger-soft/40")}>
                        <div role="cell" className="flex min-w-0">
                        <button onClick={() => onOpen(l.id)} className="flex min-w-0 flex-1 flex-col justify-center px-3 text-left transition-colors hover:bg-surface-2">
                          <span className="truncate text-fg">{l.nombre}</span>
                          <span className="truncate text-[12px] text-fg-subtle">
                            {l.categoria_label} · {placeLabel(l, scope)}
                          </span>
                        </button>
                        </div>
                        <PickerCell
                          label={`Estado de ${l.nombre}`}
                          disabled={!canEdit}
                          display={<StagePill name={stage.name} color={stage.color} />}
                          options={stages.map((s) => ({ value: String(s.id), label: s.name, color: s.color }))}
                          value={String(l.stage_id)}
                          onChange={(v) => Number(v) !== l.stage_id && onStageChange(l, Number(v))}
                        />
                        <PickerCell
                          label={`Responsable de ${l.nombre}`}
                          disabled={!canEdit}
                          display={u ? <><Avatar name={u.name} color={u.avatar_color} size={20} /><span className="truncate">{u.name}</span></> : <span className="text-fg-subtle">Sin asignar</span>}
                          options={[{ value: NONE, label: "Sin asignar" }, ...users.map((x) => ({ value: String(x.id), label: x.name, color: x.avatar_color }))]}
                          value={l.assigned_to == null ? NONE : String(l.assigned_to)}
                          onChange={(v) => onPatch(l.id, { assigned_to: v === NONE ? null : Number(v) })}
                        />
                        <label role="cell" className={cn("flex items-center px-3", due === "overdue" ? "text-danger" : due === "today" ? "text-accent" : "text-fg-muted")}>
                          <span className="sr-only">Próximo seguimiento de {l.nombre}</span>
                          <input
                            type="date"
                            disabled={!canEdit}
                            value={l.next_follow_up_at ? toDateInput(l.next_follow_up_at) : ""}
                            onChange={(e) => onPatch(l.id, { next_follow_up_at: e.target.value ? new Date(`${e.target.value}T09:00:00`).toISOString() : null })}
                            title={formatDue(l.next_follow_up_at)}
                            className="w-full bg-transparent text-[13px] outline-none [color-scheme:inherit]"
                          />
                        </label>
                        <PickerCell
                          label={`Prioridad de ${l.nombre}`}
                          disabled={!canEdit}
                          display={p ? <><span className="size-1.5 rounded-full" style={{ backgroundColor: p.color }} />{p.label}</> : <span className="text-fg-subtle">—</span>}
                          options={[{ value: NONE, label: "Sin prioridad" }, ...PRIORITIES.map((x) => ({ value: x.value, label: x.label, color: x.color }))]}
                          value={l.priority ?? NONE}
                          onChange={(v) => onPatch(l.id, { priority: v === NONE ? null : (v as BoardLead["priority"]) })}
                        />
                        <ValueCell pais={l.pais} value={l.deal_value} disabled={!canEdit} label={`Valor de ${l.nombre}`} onCommit={(v) => onPatch(l.id, { deal_value: v == null ? null : String(v) })} />
                        <PickerCell
                          label={`Canal de ${l.nombre}`}
                          disabled={!canEdit}
                          display={l.contact_channel ? CHANNELS.find((c) => c.value === l.contact_channel)?.label : <span className="text-fg-subtle">—</span>}
                          options={[{ value: NONE, label: "Sin canal" }, ...CHANNELS]}
                          value={l.contact_channel ?? NONE}
                          onChange={(v) => onPatch(l.id, { contact_channel: v === NONE ? null : v })}
                        />
                        <div role="cell" className="flex items-center whitespace-nowrap px-3 text-fg-muted">{relativeTime(l.last_contact_at)}</div>
                        <div role="cell" className="flex items-center px-3">
                          <ScoreBadge score={l.score} />
                        </div>
                      </div>
                    );
                  })}

                  {rows.length === 0 && (
                    <div role="row">
                      <div role="cell" className="px-3 py-4 text-[13px] text-fg-subtle">Sin leads en esta etapa</div>
                    </div>
                  )}

                  <div role="row" className={cn("grid min-h-9 items-center py-1.5 border-t border-border bg-surface-2/60 text-[12px] text-fg-muted", COLS)}>
                    <div role="cell" className="px-3 font-mono">{rows.length} {rows.length === 1 ? "lead" : "leads"}</div>
                    <div role="cell" />
                    <div role="cell" />
                    <div role="cell" className={cn("px-3 font-mono", overdue > 0 && "text-danger")}>{overdue > 0 ? `${overdue} vencidos` : ""}</div>
                    <div role="cell" />
                    <div role="cell" className="px-3 text-right font-mono tabular text-fg">{hasAmount(total) ? money.total(total) : "—"}</div>
                    <div role="cell" />
                    <div role="cell" />
                    <div role="cell" />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function toDateInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function ValueCell({ pais, value, disabled, label, onCommit }: { pais: Pais; value: string | null; disabled: boolean; label: string; onCommit: (v: number | null) => void }) {
  const [editing, setEditing] = useState(false);
  const money = useMoneyFormat();
  if (editing && !disabled) {
    return (
      <div role="cell" className="flex">
      <input
        autoFocus
        type="number"
        min={0}
        step={50}
        aria-label={label}
        defaultValue={value ?? ""}
        onBlur={(e) => {
          setEditing(false);
          const v = e.target.value === "" ? null : Number(e.target.value);
          if (v !== (value == null ? null : Number(value))) onCommit(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setEditing(false);
        }}
        className="w-full bg-surface-2 px-3 text-right font-mono text-[13px] outline-none ring-2 ring-inset ring-accent/40"
      />
      </div>
    );
  }
  return (
    <div role="cell" className="flex">
    <button aria-label={label} disabled={disabled} onClick={() => setEditing(true)} className="w-full px-3 text-right font-mono text-[13px] tabular text-fg transition-colors hover:bg-surface-2 disabled:pointer-events-none">
      {value && Number(value) > 0 ? money.one(Number(value), pais) : <span className="text-fg-subtle">—</span>}
    </button>
    </div>
  );
}
