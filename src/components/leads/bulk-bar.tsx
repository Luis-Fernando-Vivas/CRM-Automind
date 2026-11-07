"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Ban, Download, KanbanSquare, Loader2, Tag, UserRound, Workflow, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Avatar, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Kbd, Popover, PopoverContent, PopoverTrigger } from "@/components/ui/primitives";
import { NONE, type Selection } from "@/lib/leads/filters";
import { motionMenu } from "@/lib/motion";
import { nf } from "@/lib/utils";
import { OptionList } from "./option-list";
import { type Facets, useBulkAction } from "./use-leads";

export async function downloadExport(selection: Selection, format: "csv" | "xlsx") {
  const id = toast.loading(`Generando ${format.toUpperCase()}…`);
  try {
    const res = await fetch("/api/leads/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ selection, format }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({})) as { error?: string }).error ?? "Error al exportar");
    const blob = await res.blob();
    const name = res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? `leads.${format}`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success(`Exportado ${name}`, { id });
  } catch (e) {
    toast.error((e as Error).message, { id });
  }
}

export function BulkBar({
  count,
  selection,
  facets,
  canEdit,
  onClear,
  allMatching,
  onSelectAllMatching,
  total,
}: {
  count: number;
  selection: Selection | null;
  facets: Facets | undefined;
  canEdit: boolean;
  onClear: () => void;
  allMatching: boolean;
  onSelectAllMatching: () => void;
  total: number;
}) {
  const bulk = useBulkAction();
  const [tagOpen, setTagOpen] = useState(false);
  const [newTag, setNewTag] = useState("");
  const run = (action: Parameters<typeof bulk.mutate>[0]["action"], label: string) => selection && bulk.mutate({ selection, action, label });

  return (
    <AnimatePresence>
      {count > 0 && selection && (
        <motion.div
          initial={{ y: 12, opacity: 0, x: "-50%" }}
          animate={{ y: 0, opacity: 1, x: "-50%" }}
          exit={{ y: 12, opacity: 0, x: "-50%" }}
          transition={motionMenu}
          role="toolbar"
          aria-label="Acciones sobre la selección"
          className="fixed bottom-6 left-1/2 z-30 flex max-w-[calc(100vw-24px)] items-center gap-1 overflow-x-auto rounded-[14px] border border-border bg-surface p-1.5 shadow-lg scrollbar-thin md:left-[calc(50%+120px)]"
        >
          <div className="flex shrink-0 items-center gap-2 pl-2 pr-1">
            <span className="tabular font-mono text-[13px] text-fg">{nf.format(count)}</span>
            <span className="hidden text-[13px] text-fg-muted sm:inline">seleccionados</span>
            {!allMatching && total > count && (
              <button onClick={onSelectAllMatching} className="hidden whitespace-nowrap text-[12px] font-medium text-accent hover:underline md:inline">
                Seleccionar los {nf.format(total)}
              </button>
            )}
          </div>
          <span className="mx-1 h-5 w-px shrink-0 bg-border" />

          {canEdit && (
            <>
              <Button size="sm" variant="ghost" disabled={bulk.isPending} onClick={() => run({ type: "send_to_board" }, "Enviados al tablero")}>
                <KanbanSquare /> <span className="hidden sm:inline">Enviar al tablero</span>
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="ghost">
                    <Workflow /> <span className="hidden sm:inline">Estado</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top">
                  <DropdownMenuItem onSelect={() => run({ type: "stage", stageId: null }, "Estado: sin contactar")}>
                    <span className="size-2 rounded-full bg-fg-subtle" /> Sin contactar
                  </DropdownMenuItem>
                  {facets?.stage_id.map((s) => (
                    <DropdownMenuItem key={s.value} onSelect={() => run({ type: "stage", stageId: Number(s.value) }, `Estado: ${s.label}`)}>
                      <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} /> {s.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="ghost">
                    <UserRound /> <span className="hidden sm:inline">Asignar</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top">
                  {facets?.assigned_to.map((u) => (
                    <DropdownMenuItem key={u.value} onSelect={() => run({ type: "assign", userId: Number(u.value) }, `Asignados a ${u.label}`)}>
                      <Avatar name={u.label} color={u.color} size={18} /> {u.label}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => run({ type: "assign", userId: null }, "Sin vendedor")}>Quitar vendedor</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Popover open={tagOpen} onOpenChange={setTagOpen}>
                <PopoverTrigger asChild>
                  <Button size="sm" variant="ghost">
                    <Tag /> <span className="hidden sm:inline">Etiqueta</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent side="top" className="p-0">
                  <OptionList
                    multi={false}
                    options={(facets?.tags ?? []).filter((t) => t.value !== NONE).map((t) => ({ value: t.value, label: t.label, color: t.color, count: t.count }))}
                    selected={[]}
                    emptyText="Aún no hay etiquetas: crea una abajo"
                    onChange={(v) => {
                      const t = facets?.tags.find((x) => x.value === v[0]);
                      if (t) run({ type: "tag", tagId: Number(t.value) }, `Etiqueta «${t.label}»`);
                      setTagOpen(false);
                    }}
                    footer={
                      <form
                        className="flex gap-1"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!newTag.trim()) return;
                          run({ type: "tag", newTag: newTag.trim() }, `Etiqueta «${newTag.trim()}»`);
                          setNewTag("");
                          setTagOpen(false);
                        }}
                      >
                        <input value={newTag} onChange={(e) => setNewTag(e.target.value)} placeholder="Nueva etiqueta…" aria-label="Nueva etiqueta" maxLength={40} className="h-7 flex-1 rounded-md border border-border bg-surface px-2 text-[12px] outline-none focus:border-accent" />
                        <Button size="sm" variant="soft" type="submit">
                          Crear
                        </Button>
                      </form>
                    }
                  />
                </PopoverContent>
              </Popover>

              <Button size="sm" variant="ghost" onClick={() => run({ type: "do_not_contact", value: true }, "Marcados «No contactar»")} title="Marcar como No contactar (CASL)">
                <Ban /> <span className="hidden lg:inline">No contactar</span>
              </Button>
            </>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="ghost">
                <Download /> <span className="hidden sm:inline">Exportar</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top">
              <DropdownMenuItem onSelect={() => downloadExport(selection, "xlsx")}>Excel (.xlsx)</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => downloadExport(selection, "csv")}>CSV</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {bulk.isPending && <Loader2 className="mx-1 size-4 shrink-0 animate-spin text-accent" />}
          <span className="mx-1 h-5 w-px shrink-0 bg-border" />
          <Button size="icon-sm" variant="ghost" onClick={onClear} aria-label="Quitar selección" title="Quitar selección (Esc)">
            <X />
          </Button>
          <Kbd className="mr-1 hidden md:inline-flex">Esc</Kbd>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
