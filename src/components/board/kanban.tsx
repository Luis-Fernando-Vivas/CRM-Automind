"use client";

import {
  closestCorners,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { hasAmount, sumAmounts } from "@/lib/country";
import { useMoneyFormat } from "./follow-up";
import { LeadCard, type UserMini } from "./lead-card";
import type { BoardLead, BoardStage } from "./use-board";

type Columns = Record<string, number[]>;

/**
 * Detección de colisión: prioriza la tarjeta bajo el puntero, después la columna bajo el puntero
 * (permite soltar en columnas vacías) y, si el puntero está fuera de todo, la esquina más cercana.
 */
const collision: CollisionDetection = (args) => {
  const within = pointerWithin(args);
  if (within.length) {
    const cards = within.filter((c) => !String(c.id).startsWith("col-"));
    return cards.length ? cards : within;
  }
  return closestCorners(args);
};
const colId = (stageId: number) => `col-${stageId}`;

function buildColumns(stages: BoardStage[], leads: BoardLead[]): Columns {
  const cols: Columns = Object.fromEntries(stages.map((s) => [colId(s.id), [] as number[]]));
  const sorted = [...leads].sort((a, b) => (a.board_position ?? Infinity) - (b.board_position ?? Infinity) || a.id - b.id);
  for (const l of sorted) cols[colId(l.stage_id)]?.push(l.id);
  return cols;
}

function SortableCard({ lead, user, canEdit, onOpen }: { lead: BoardLead; user?: UserMini; canEdit: boolean; onOpen: (id: number) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: lead.id, disabled: !canEdit });
  return (
    <LeadCard
      ref={setNodeRef}
      lead={lead}
      user={user}
      canEdit={canEdit}
      onOpen={onOpen}
      dragging={isDragging}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      // dnd-kit asigna role="button"; conservamos la descripción accesible
      aria-roledescription="tarjeta arrastrable"
    />
  );
}

function Column({
  stage,
  ids,
  leadsById,
  usersById,
  canEdit,
  onOpen,
}: {
  stage: BoardStage;
  ids: number[];
  leadsById: Map<number, BoardLead>;
  usersById: Map<number, UserMini>;
  canEdit: boolean;
  onOpen: (id: number) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: colId(stage.id) });
  const money = useMoneyFormat();
  const leads = ids.map((id) => leadsById.get(id)).filter((l): l is BoardLead => !!l);
  const total = sumAmounts(leads);

  return (
    <section aria-label={`${stage.name}, ${leads.length} leads`} className="flex w-[296px] shrink-0 flex-col rounded-2xl bg-surface-2/60">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 pb-2 pt-3">
        <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: stage.color }} />
        <h2 className="truncate text-[14px] text-fg">{stage.name}</h2>
        <span className="font-mono text-[12px] text-fg-subtle">{leads.length}</span>
        {hasAmount(total) && <span className={cn("font-mono text-[12px] text-fg-muted tabular", Object.keys(total).length > 1 ? "w-full" : "ml-auto")}>{money.total(total)}</span>}
      </header>
      <div ref={setNodeRef} className={cn("flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2 scrollbar-thin transition-colors", isOver && "bg-surface-3/50 rounded-b-2xl")}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {leads.map((l) => (
            <SortableCard key={l.id} lead={l} user={l.assigned_to != null ? usersById.get(l.assigned_to) : undefined} canEdit={canEdit} onOpen={onOpen} />
          ))}
        </SortableContext>
        {leads.length === 0 && (
          <div className="flex h-20 items-center justify-center rounded-xl border border-dashed border-border-strong text-[12px] text-fg-subtle">
            {canEdit ? "Suelta una tarjeta aquí" : "Sin leads"}
          </div>
        )}
      </div>
    </section>
  );
}

export interface DropResult {
  leadId: number;
  stageId: number;
  beforeId: number | null;
  afterId: number | null;
  optimisticPosition: number;
}

export function Kanban({
  stages,
  leads,
  users,
  canEdit,
  onOpen,
  onDrop,
}: {
  stages: BoardStage[];
  leads: BoardLead[];
  users: UserMini[];
  canEdit: boolean;
  onOpen: (id: number) => void;
  /** Devuelve false si el movimiento se cancela (p. ej. no se indicó motivo de pérdida). */
  onDrop: (r: DropResult) => void;
}) {
  const leadsById = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads]);
  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const [columns, setColumns] = useState<Columns>(() => buildColumns(stages, leads));
  const [activeId, setActiveId] = useState<number | null>(null);

  // Sincroniza con los datos del servidor cuando no se está arrastrando
  useEffect(() => {
    if (activeId == null) setColumns(buildColumns(stages, leads));
  }, [stages, leads, activeId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const findContainer = (id: string | number): string | undefined => {
    if (typeof id === "string" && id in columns) return id;
    return Object.keys(columns).find((k) => columns[k]!.includes(Number(id)));
  };

  const onDragStart = (e: DragStartEvent) => setActiveId(Number(e.active.id));

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const from = findContainer(active.id);
    const to = findContainer(over.id);
    if (!from || !to || from === to) return;
    setColumns((cols) => {
      const fromItems = cols[from]!.filter((x) => x !== Number(active.id));
      const toItems = [...cols[to]!];
      const overIndex = toItems.indexOf(Number(over.id));
      const index = overIndex >= 0 ? overIndex : toItems.length;
      toItems.splice(index, 0, Number(active.id));
      return { ...cols, [from]: fromItems, [to]: toItems };
    });
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const id = Number(active.id);
    setActiveId(null);
    if (!over) return setColumns(buildColumns(stages, leads));
    const container = findContainer(over.id) ?? findContainer(active.id);
    if (!container) return;

    let items = columns[container]!;
    const oldIndex = items.indexOf(id);
    const overIndex = items.indexOf(Number(over.id));
    if (oldIndex >= 0 && overIndex >= 0 && oldIndex !== overIndex) {
      items = [...items];
      items.splice(oldIndex, 1);
      items.splice(overIndex, 0, id);
      setColumns((c) => ({ ...c, [container]: items }));
    }
    const idx = items.indexOf(id);
    const beforeId = idx > 0 ? items[idx - 1]! : null;
    const afterId = idx < items.length - 1 ? items[idx + 1]! : null;
    const stageId = Number(container.slice(4));
    const lead = leadsById.get(id);
    if (!lead) return;

    const bp = beforeId != null ? leadsById.get(beforeId)?.board_position ?? null : null;
    const ap = afterId != null ? leadsById.get(afterId)?.board_position ?? null : null;
    const optimisticPosition = bp != null && ap != null ? (bp + ap) / 2 : bp != null ? bp + 1024 : ap != null ? ap - 1024 : Date.now() / 1000;

    const sameSpot = lead.stage_id === stageId && (lead.board_position ?? 0) > (bp ?? -Infinity) && (lead.board_position ?? 0) < (ap ?? Infinity);
    if (sameSpot) return;
    onDrop({ leadId: id, stageId, beforeId, afterId, optimisticPosition });
  };

  const active = activeId != null ? leadsById.get(activeId) : undefined;
  const stageName = (container?: string) => stages.find((s) => colId(s.id) === container)?.name ?? "";

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActiveId(null);
        setColumns(buildColumns(stages, leads));
      }}
      accessibility={{
        screenReaderInstructions: { draggable: "Pulsa espacio o Enter para coger la tarjeta. Usa las flechas para moverla y espacio o Enter para soltarla. Escape cancela." },
        announcements: {
          onDragStart: ({ active }) => `Has cogido ${leadsById.get(Number(active.id))?.nombre ?? "la tarjeta"}`,
          onDragOver: ({ active, over }) => (over ? `${leadsById.get(Number(active.id))?.nombre} sobre ${stageName(findContainer(over.id))}` : ""),
          onDragEnd: ({ active, over }) => (over ? `${leadsById.get(Number(active.id))?.nombre} soltado en ${stageName(findContainer(over.id))}` : "Movimiento cancelado"),
          onDragCancel: () => "Movimiento cancelado",
        },
      }}
    >
      <div className="flex h-full gap-3 overflow-x-auto px-4 pb-4 pt-4 scrollbar-thin md:px-6">
        {stages.map((s) => (
          <Column key={s.id} stage={s} ids={columns[colId(s.id)] ?? []} leadsById={leadsById} usersById={usersById} canEdit={canEdit} onOpen={onOpen} />
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }}>
        {active ? (
          <div className="scale-[1.02]">
            <LeadCard lead={active} user={active.assigned_to != null ? usersById.get(active.assigned_to) : undefined} canEdit={canEdit} overlay />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
