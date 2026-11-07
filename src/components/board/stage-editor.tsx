"use client";

import { closestCenter, DndContext, type DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { GripVertical, Plus, Settings2, Trash2 } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, Input, Popover, PopoverContent, PopoverTrigger } from "@/components/ui/primitives";
import { api, cn } from "@/lib/utils";
import type { BoardStage } from "./use-board";

/** Paleta contenida: progresión de grises a azul tinta + verde/rojo para resultados. */
const SWATCHES = ["#8a93a6", "#6f83b8", "#5671c2", "#3f5fc4", "#2b4fc4", "#5b8a8a", "#b45309", "#16a34a", "#dc2626", "#737373"];
const KINDS = [
  { value: "open", label: "Abierta" },
  { value: "won", label: "Ganada" },
  { value: "lost", label: "Perdida (pide motivo)" },
] as const;

function StageRow({ stage, stages, counts, onChange, onDelete }: { stage: BoardStage; stages: BoardStage[]; counts: Map<number, number>; onChange: (p: Partial<BoardStage>) => void; onDelete: (moveTo: number | null) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stage.id });
  const [name, setName] = useState(stage.name);
  useEffect(() => setName(stage.name), [stage.name]);
  const n = counts.get(stage.id) ?? 0;

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn("flex items-center gap-2 rounded-lg border border-border bg-surface px-2 py-1.5", isDragging && "z-10 shadow-md")}>
      <button {...attributes} {...listeners} className="cursor-grab rounded p-1 text-fg-subtle hover:bg-surface-2 active:cursor-grabbing" aria-label={`Reordenar ${stage.name}`}>
        <GripVertical className="size-4" />
      </button>
      <Popover>
        <PopoverTrigger asChild>
          <button className="size-5 shrink-0 rounded-md border border-border" style={{ backgroundColor: stage.color }} aria-label={`Color de ${stage.name}`} />
        </PopoverTrigger>
        <PopoverContent className="grid w-auto grid-cols-5 gap-1.5 p-2">
          {SWATCHES.map((c) => (
            <button key={c} onClick={() => onChange({ color: c })} aria-label={`Color ${c}`} className={cn("size-6 rounded-md border border-border", c === stage.color && "ring-2 ring-ring ring-offset-2 ring-offset-surface")} style={{ backgroundColor: c }} />
          ))}
        </PopoverContent>
      </Popover>
      <Input
        value={name}
        aria-label="Nombre de la etapa"
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() && name.trim() !== stage.name && onChange({ name: name.trim() })}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className="h-7 flex-1 border-transparent bg-transparent shadow-none hover:border-border"
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="xs" variant="ghost" className="w-28 justify-start">
            {KINDS.find((k) => k.value === stage.kind)?.label.split(" (")[0]}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {KINDS.map((k) => (
            <DropdownMenuItem key={k.value} onSelect={() => onChange({ kind: k.value })}>
              {k.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="w-8 text-right font-mono text-[12px] text-fg-subtle" title="Leads en esta etapa">
        {n}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-xs" variant="ghost" aria-label={`Eliminar ${stage.name}`}>
            <Trash2 />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>{n > 0 ? `Mover sus ${n} leads a…` : "Eliminar etapa"}</DropdownMenuLabel>
          {n > 0 &&
            stages
              .filter((s) => s.id !== stage.id)
              .map((s) => (
                <DropdownMenuItem key={s.id} onSelect={() => onDelete(s.id)}>
                  <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} /> {s.name}
                </DropdownMenuItem>
              ))}
          {n > 0 && <DropdownMenuSeparator />}
          <DropdownMenuItem danger onSelect={() => onDelete(null)}>
            {n > 0 ? "Sacarlos del pipeline y eliminar" : "Eliminar"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

export function StageEditor({ stages, counts }: { stages: BoardStage[]; counts: Map<number, number> }) {
  const qc = useQueryClient();
  const [order, setOrder] = useState(stages);
  useEffect(() => setOrder(stages), [stages]);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["board"] });
    qc.invalidateQueries({ queryKey: ["facets"] });
    qc.invalidateQueries({ queryKey: ["board-summary"] });
  };
  const onError = (e: Error) => toast.error(e.message);

  const patch = useMutation({ mutationFn: ({ id, p }: { id: number; p: Partial<BoardStage> }) => api(`/api/stages/${id}`, { method: "PATCH", json: p }), onSuccess: refresh, onError });
  const reorder = useMutation({ mutationFn: (ids: number[]) => api("/api/stages", { method: "PUT", json: { ids } }), onSuccess: refresh, onError });
  const create = useMutation({ mutationFn: () => api("/api/stages", { method: "POST", json: { name: "Nueva etapa", color: "#8a93a6", kind: "open" } }), onSuccess: refresh, onError });
  const remove = useMutation({
    mutationFn: ({ id, moveTo }: { id: number; moveTo: number | null }) => api<{ moved: number }>(`/api/stages/${id}${moveTo ? `?moveTo=${moveTo}` : ""}`, { method: "DELETE" }),
    onSuccess: (r) => {
      toast.success(r.moved ? `Etapa eliminada · ${r.moved} leads movidos` : "Etapa eliminada");
      refresh();
      qc.invalidateQueries({ queryKey: ["leads"] });
    },
    onError,
  });

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const next = arrayMove(order, order.findIndex((s) => s.id === active.id), order.findIndex((s) => s.id === over.id));
    setOrder(next);
    reorder.mutate(next.map((s) => s.id));
  };

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button size="sm" variant="ghost">
          <Settings2 /> <span className="hidden lg:inline">Etapas</span>
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[85vh] w-[94vw] max-w-xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-border bg-surface shadow-lg animate-pop">
          <div className="border-b border-border px-6 py-4">
            <Dialog.Title className="text-[16px] font-medium">Etapas del pipeline</Dialog.Title>
            <Dialog.Description className="mt-0.5 text-[13px] text-fg-muted">Arrastra para reordenar. Las etapas «perdida» piden el motivo al mover un lead</Dialog.Description>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4 scrollbar-thin">
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={order.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                <ul className="space-y-1.5">
                  {order.map((s) => (
                    <StageRow key={s.id} stage={s} stages={order} counts={counts} onChange={(p) => patch.mutate({ id: s.id, p })} onDelete={(moveTo) => remove.mutate({ id: s.id, moveTo })} />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
          </div>
          <div className="flex justify-between border-t border-border px-6 py-3">
            <Button variant="ghost" onClick={() => create.mutate()} disabled={create.isPending}>
              <Plus /> Añadir etapa
            </Button>
            <Dialog.Close asChild>
              <Button variant="primary">Listo</Button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
