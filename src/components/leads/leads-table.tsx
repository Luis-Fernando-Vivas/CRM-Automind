"use client";

import { type Column, flexRender, type Header, type Table } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, ChevronDown, EyeOff, Pin, PinOff, SearchX } from "lucide-react";
import { type CSSProperties, memo, useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { LeadListRow } from "./use-leads";

export type Density = "compact" | "normal" | "comfortable";
export const ROW_HEIGHT: Record<Density, number> = { compact: 32, normal: 40, comfortable: 52 };

function pinStyle(column: Column<LeadListRow>, header = false): CSSProperties {
  const pinned = column.getIsPinned();
  const lastLeft = pinned === "left" && column.getIsLastColumn("left");
  return {
    width: column.getSize(),
    minWidth: column.getSize(),
    maxWidth: column.getSize(),
    position: pinned ? "sticky" : "relative",
    left: pinned === "left" ? column.getStart("left") : undefined,
    right: pinned === "right" ? column.getAfter("right") : undefined,
    zIndex: pinned ? (header ? 3 : 1) : header ? 2 : 0,
    boxShadow: lastLeft ? "inset -1px 0 0 var(--border)" : undefined,
  };
}

function HeaderCell({ header, table, onReorder }: { header: Header<LeadListRow, unknown>; table: Table<LeadListRow>; onReorder: (from: string, to: string) => void }) {
  const col = header.column;
  const canSort = col.getCanSort() && !!col.columnDef.meta?.sortId;
  const sorted = col.getIsSorted();
  const sortIndex = col.getSortIndex();
  const multi = table.getState().sorting.length > 1;
  const [over, setOver] = useState(false);
  const align = col.columnDef.meta?.align;
  const isSelect = col.id === "select";

  return (
    <div
      role="columnheader"
      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"}
      style={pinStyle(col, true)}
      draggable={!isSelect && !col.getIsPinned()}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/column", col.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("text/column")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const from = e.dataTransfer.getData("text/column");
        if (from && from !== col.id) onReorder(from, col.id);
      }}
      className={cn("group/h flex h-9 shrink-0 items-center border-b border-border bg-bg text-[12px] text-fg-subtle", isSelect ? "justify-center" : "px-3", over && "bg-accent-soft")}
    >
      {isSelect ? (
        flexRender(col.columnDef.header, header.getContext())
      ) : (
        <>
          <button
            className={cn("flex min-w-0 flex-1 items-center gap-1 text-left hover:text-fg", align === "right" && "flex-row-reverse text-right", !canSort && "cursor-default")}
            onClick={(e) => canSort && col.toggleSorting(undefined, e.shiftKey)}
            title={canSort ? "Clic para ordenar · Mayús+clic para orden múltiple" : undefined}
          >
            <span className="truncate">{flexRender(col.columnDef.header, header.getContext())}</span>
            {sorted && (
              <span className="flex items-center text-accent">
                {sorted === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
                {multi && <span className="text-[9px]">{sortIndex + 1}</span>}
              </span>
            )}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="ml-1 rounded p-0.5 text-fg-subtle opacity-0 transition-opacity hover:bg-surface-3 hover:text-fg focus-visible:opacity-100 group-hover/h:opacity-100" aria-label={`Opciones de ${col.columnDef.meta?.label}`}>
                <ChevronDown className="size-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canSort && (
                <>
                  <DropdownMenuItem onSelect={() => col.toggleSorting(false)}>
                    <ArrowUp /> Ascendente
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => col.toggleSorting(true)}>
                    <ArrowDown /> Descendente
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              {col.getIsPinned() ? (
                <DropdownMenuItem onSelect={() => col.pin(false)}>
                  <PinOff /> Desfijar
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onSelect={() => col.pin("left")}>
                  <Pin /> Fijar a la izquierda
                </DropdownMenuItem>
              )}
              {col.getCanHide() && (
                <DropdownMenuItem onSelect={() => col.toggleVisibility(false)}>
                  <EyeOff /> Ocultar columna
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
      {col.getCanResize() && (
        <div
          onMouseDown={header.getResizeHandler()}
          onTouchStart={header.getResizeHandler()}
          onDoubleClick={() => col.resetSize()}
          role="separator"
          aria-orientation="vertical"
          aria-label={`Redimensionar ${col.columnDef.meta?.label}`}
          className={cn("absolute right-0 top-0 z-10 h-full w-1.5 cursor-col-resize touch-none select-none after:absolute after:right-0 after:top-1/4 after:h-1/2 after:w-px after:bg-border-strong after:opacity-0 hover:after:opacity-100", col.getIsResizing() && "after:!bg-accent after:opacity-100")}
        />
      )}
    </div>
  );
}

const Row = memo(function Row({
  row,
  start,
  height,
  focused,
  selected,
  openId,
  onOpen,
  onFocus,
  colKey,
}: {
  row: ReturnType<Table<LeadListRow>["getRowModel"]>["rows"][number];
  start: number;
  height: number;
  focused: boolean;
  selected: boolean;
  openId: number | null;
  onOpen: (id: number) => void;
  onFocus: (i: number) => void;
  colKey: string;
}) {
  void colKey; // fuerza re-render cuando cambian columnas visibles/orden/tamaño
  const r = row.original;
  return (
    <div
      role="row"
      aria-rowindex={row.index + 2}
      aria-selected={selected}
      data-index={row.index}
      onClick={() => {
        onFocus(row.index);
        onOpen(r.id);
      }}
      className={cn(
        "group/r absolute left-0 flex w-full cursor-pointer border-b border-border text-[13px] transition-colors",
        selected ? "bg-accent-soft/60" : "bg-surface hover:bg-surface-2",
        openId === r.id && "bg-accent-soft",
        focused && "outline outline-2 -outline-offset-2 outline-accent/60",
      )}
      style={{ transform: `translateY(${start}px)`, height }}
    >
      {row.getVisibleCells().map((cell) => {
        const pinned = cell.column.getIsPinned();
        const align = cell.column.columnDef.meta?.align;
        return (
          <div
            key={cell.id}
            role="gridcell"
            style={pinStyle(cell.column)}
            className={cn(
              "flex shrink-0 items-center overflow-hidden",
              cell.column.id === "select" ? "justify-center" : "px-3",
              align === "right" && "justify-end",
              pinned && (selected ? "bg-[color-mix(in_oklab,var(--accent-soft)_60%,var(--surface))]" : openId === r.id ? "bg-accent-soft" : "bg-surface group-hover/r:bg-surface-2"),
            )}
          >
            {flexRender(cell.column.columnDef.cell, cell.getContext())}
          </div>
        );
      })}
    </div>
  );
});

export function LeadsTable({
  table,
  density,
  loading,
  hasNextPage,
  fetchNextPage,
  isFetchingNextPage,
  onOpen,
  openId,
  isSelected,
  toggleSelected,
  onReorder,
  onClearFilters,
  hasFilters,
  renderKey,
}: {
  table: Table<LeadListRow>;
  density: Density;
  loading: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => void;
  isFetchingNextPage: boolean;
  onOpen: (id: number) => void;
  openId: number | null;
  isSelected: (id: number) => boolean;
  toggleSelected: (id: number, shift: boolean) => void;
  onReorder: (from: string, to: string) => void;
  onClearFilters: () => void;
  hasFilters: boolean;
  /** Cambia cuando cambian datos que afectan a las celdas (búsqueda, facetas). */
  renderKey: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rows = table.getRowModel().rows;
  const height = ROW_HEIGHT[density];
  const [focused, setFocused] = useState(-1);

  const virtualizer = useVirtualizer({
    count: rows.length + (hasNextPage ? 8 : 0),
    getScrollElement: () => scrollRef.current,
    estimateSize: () => height,
    overscan: 12,
  });
  useEffect(() => virtualizer.measure(), [height, virtualizer]);

  const items = virtualizer.getVirtualItems();
  const lastIndex = items[items.length - 1]?.index ?? 0;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && lastIndex >= rows.length - 30) fetchNextPage();
  }, [lastIndex, rows.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const totalWidth = table.getVisibleLeafColumns().reduce((n, c) => n + c.getSize(), 0);
  const colKey = JSON.stringify([table.getState().columnOrder, table.getState().columnVisibility, table.getState().columnSizing, table.getState().columnPinning, renderKey]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input,button,a,[role=menu]")) return;
    const max = rows.length - 1;
    if (e.key === "ArrowDown" || e.key === "j") {
      e.preventDefault();
      const n = Math.min(max, focused + 1);
      setFocused(n);
      virtualizer.scrollToIndex(n, { align: "auto" });
    } else if (e.key === "ArrowUp" || e.key === "k") {
      e.preventDefault();
      const n = Math.max(0, focused - 1);
      setFocused(n);
      virtualizer.scrollToIndex(n, { align: "auto" });
    } else if (e.key === "Enter" && rows[focused]) {
      e.preventDefault();
      onOpen(rows[focused]!.original.id);
    } else if (e.key === "x" && rows[focused]) {
      e.preventDefault();
      toggleSelected(rows[focused]!.original.id, e.shiftKey);
    }
  };

  if (!loading && rows.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          icon={<SearchX />}
          title="Ningún lead coincide"
          description="Prueba a quitar algún filtro o a buscar otro término. La búsqueda ignora mayúsculas y acentos."
          action={hasFilters ? <Button onClick={onClearFilters}>Limpiar filtros y búsqueda</Button> : undefined}
        />
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      role="grid"
      aria-label="Leads"
      aria-rowcount={rows.length + 1}
      aria-colcount={table.getVisibleLeafColumns().length}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onFocus={() => focused < 0 && rows.length && setFocused(0)}
      className="relative min-h-0 flex-1 overflow-auto scrollbar-thin focus-visible:outline-none"
    >
      <div style={{ width: totalWidth, minWidth: "100%" }}>
        <div role="row" className="sticky top-0 z-10 flex" style={{ width: totalWidth, minWidth: "100%" }}>
          {table.getHeaderGroups()[0]!.headers.map((h) => (
            <HeaderCell key={h.id} header={h} table={table} onReorder={onReorder} />
          ))}
          <div className="flex-1 border-b border-border bg-bg" />
        </div>

        <div className="relative" style={{ height: loading && !rows.length ? height * 20 : virtualizer.getTotalSize() }}>
          {loading && !rows.length
            ? Array.from({ length: 20 }, (_, i) => (
                <div key={i} className="absolute left-0 flex w-full items-center gap-4 border-b border-border px-3" style={{ transform: `translateY(${i * height}px)`, height }}>
                  <Skeleton className="size-4" />
                  <Skeleton className="h-3.5 w-48" />
                  <Skeleton className="h-3.5 w-10" />
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-3.5 w-32" />
                  <Skeleton className="hidden h-3.5 w-24 md:block" />
                </div>
              ))
            : items.map((vi) => {
                const row = rows[vi.index];
                if (!row)
                  return (
                    <div key={`sk${vi.index}`} className="absolute left-0 flex w-full items-center gap-4 border-b border-border px-3" style={{ transform: `translateY(${vi.start}px)`, height }}>
                      <Skeleton className="size-4" />
                      <Skeleton className="h-3.5 w-48" />
                      <Skeleton className="h-3.5 w-10" />
                      <Skeleton className="h-3.5 w-28" />
                    </div>
                  );
                return (
                  <Row
                    key={row.original.id}
                    row={row}
                    start={vi.start}
                    height={height}
                    focused={focused === vi.index}
                    selected={isSelected(row.original.id)}
                    openId={openId}
                    onOpen={onOpen}
                    onFocus={setFocused}
                    colKey={colKey}
                  />
                );
              })}
        </div>
      </div>
    </div>
  );
}
