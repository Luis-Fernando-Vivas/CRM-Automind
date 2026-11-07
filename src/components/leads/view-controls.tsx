"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Table } from "@tanstack/react-table";
import { Bookmark, Check, Columns3, Globe2, Lock, MoreHorizontal, Plus, Rows3, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/app/session-context";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Switch,
} from "@/components/ui/primitives";
import { api, cn } from "@/lib/utils";
import type { ViewState } from "@/server/views";
import type { Density } from "./leads-table";
import type { LeadListRow } from "./use-leads";

export interface SavedView {
  id: number;
  name: string;
  shared: boolean;
  state: ViewState;
  owner_id: number;
  owner_name: string | null;
}

export function ColumnsMenu({ table }: { table: Table<LeadListRow> }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost" aria-label="Columnas">
          <Columns3 /> <span className="hidden lg:inline">Columnas</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-96 w-56 overflow-y-auto scrollbar-thin">
        <DropdownMenuLabel>Columnas visibles</DropdownMenuLabel>
        {table
          .getAllLeafColumns()
          .filter((c) => c.getCanHide())
          .map((c) => (
            <DropdownMenuCheckboxItem key={c.id} checked={c.getIsVisible()} onCheckedChange={(v) => c.toggleVisibility(!!v)} onSelect={(e) => e.preventDefault()}>
              {c.columnDef.meta?.label ?? c.id}
            </DropdownMenuCheckboxItem>
          ))}
        <DropdownMenuSeparator />
        <p className="px-2 py-1 text-[11px] text-fg-subtle">Arrastra las cabeceras para reordenar. Doble clic en el borde para restablecer el ancho.</p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DensityMenu({ density, onChange }: { density: Density; onChange: (d: Density) => void }) {
  const opts: { v: Density; label: string }[] = [
    { v: "compact", label: "Compacta" },
    { v: "normal", label: "Normal" },
    { v: "comfortable", label: "Cómoda" },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon-sm" variant="ghost" aria-label="Densidad de filas" title="Densidad">
          <Rows3 />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Densidad</DropdownMenuLabel>
        {opts.map((o) => (
          <DropdownMenuItem key={o.v} onSelect={() => onChange(o.v)}>
            <Check className={cn(density !== o.v && "opacity-0")} /> {o.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function SavedViews({
  current,
  activeId,
  onApply,
  dirty,
}: {
  current: () => ViewState;
  activeId: number | null;
  onApply: (v: SavedView | null) => void;
  dirty: boolean;
}) {
  const qc = useQueryClient();
  const me = useSession();
  const { data: views = [] } = useQuery({ queryKey: ["views"], queryFn: () => api<SavedView[]>("/api/views") });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [shared, setShared] = useState(true);
  const active = views.find((v) => v.id === activeId) ?? null;

  const create = useMutation({
    mutationFn: () => api<SavedView>("/api/views", { method: "POST", json: { name, shared, state: current() } }),
    onSuccess: (v) => {
      qc.setQueryData<SavedView[]>(["views"], (old = []) => [...old, v]);
      onApply(v);
      setOpen(false);
      setName("");
      toast.success(`Vista «${v.name}» guardada${v.shared ? " y compartida con el equipo" : ""}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const update = useMutation({
    mutationFn: (v: SavedView) => api<SavedView>(`/api/views/${v.id}`, { method: "PATCH", json: { state: current() } }),
    onSuccess: (v) => {
      qc.invalidateQueries({ queryKey: ["views"] });
      toast.success(`Vista «${v.name}» actualizada`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (v: SavedView) => api(`/api/views/${v.id}`, { method: "DELETE" }),
    onSuccess: (_r, v) => {
      qc.setQueryData<SavedView[]>(["views"], (old = []) => old.filter((x) => x.id !== v.id));
      if (activeId === v.id) onApply(null);
      toast(`Vista «${v.name}» eliminada`);
    },
  });

  const mine = views.filter((v) => !v.shared);
  const team = views.filter((v) => v.shared);

  return (
    <div className="flex items-center gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant={active ? "soft" : "ghost"} className="max-w-56">
            <Bookmark />
            <span className="truncate">{active ? active.name : "Vistas"}</span>
            {active && dirty && <span className="size-1.5 shrink-0 rounded-full bg-warning" title="Cambios sin guardar" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-72">
          <DropdownMenuItem onSelect={() => onApply(null)}>
            <Check className={cn(activeId != null && "opacity-0")} /> Todos los leads
          </DropdownMenuItem>
          {team.length > 0 && <DropdownMenuSeparator />}
          {team.length > 0 && <DropdownMenuLabel>Equipo</DropdownMenuLabel>}
          {team.map((v) => (
            <ViewItem key={v.id} v={v} active={v.id === activeId} canDelete={v.owner_id === me.id || me.role === "admin"} onApply={onApply} onDelete={() => remove.mutate(v)} />
          ))}
          {mine.length > 0 && <DropdownMenuSeparator />}
          {mine.length > 0 && <DropdownMenuLabel>Privadas</DropdownMenuLabel>}
          {mine.map((v) => (
            <ViewItem key={v.id} v={v} active={v.id === activeId} canDelete onApply={onApply} onDelete={() => remove.mutate(v)} />
          ))}
          {active && dirty && (active.owner_id === me.id || me.role === "admin") && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => update.mutate(active)}>
                <Check /> Guardar cambios en «{active.name}»
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button size="icon-sm" variant="ghost" aria-label="Guardar vista" title="Guardar vista actual">
            <Plus />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-72 p-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) create.mutate();
            }}
            className="space-y-3"
          >
            <div className="space-y-1.5">
              <label htmlFor="view-name" className="text-[12px] font-medium">Nombre de la vista</label>
              <Input id="view-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Dentistas de Ontario con Meta Pixel" maxLength={80} />
            </div>
            <label className="flex items-center justify-between gap-2 text-[12px]">
              <span>
                <span className="font-medium">Compartir con el equipo</span>
                <span className="block text-fg-subtle">Todos podrán usarla; solo tú podrás editarla</span>
              </span>
              <Switch checked={shared} onCheckedChange={setShared} />
            </label>
            <p className="text-[11px] text-fg-subtle">Guarda filtros, búsqueda, orden, columnas y densidad.</p>
            <Button type="submit" variant="primary" className="w-full" disabled={!name.trim() || create.isPending}>
              Guardar vista
            </Button>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  );
}

function ViewItem({ v, active, canDelete, onApply, onDelete }: { v: SavedView; active: boolean; canDelete: boolean; onApply: (v: SavedView) => void; onDelete: () => void }) {
  return (
    <div className="group/v flex items-center">
      <DropdownMenuItem className="flex-1" onSelect={() => onApply(v)}>
        <Check className={cn(!active && "opacity-0")} />
        <span className="min-w-0 flex-1 truncate">{v.name}</span>
        {v.shared ? <Globe2 className="!size-3" /> : <Lock className="!size-3" />}
      </DropdownMenuItem>
      {canDelete && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="mr-1 rounded p-1 text-fg-subtle opacity-0 hover:bg-surface-2 group-hover/v:opacity-100 focus-visible:opacity-100" aria-label={`Opciones de ${v.name}`}>
              <MoreHorizontal className="size-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right">
            <DropdownMenuItem danger onSelect={onDelete}>
              <Trash2 /> Eliminar vista
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
