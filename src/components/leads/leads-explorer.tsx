"use client";

import {
  type ColumnOrderState,
  type ColumnPinningState,
  type ColumnSizingState,
  getCoreRowModel,
  type SortingState,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import { Download, Map as MapIcon, Plus, Rows3 } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCountry } from "@/components/app/country-context";
import { useCanEdit, useSession } from "@/components/app/session-context";
import { isTyping } from "@/components/app/sidebar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Kbd } from "@/components/ui/primitives";
import { countActiveConditions, EMPTY_FILTER, filterSchema, type LeadFilter, type Selection, type SortableColumn } from "@/lib/leads/filters";
import { cn, fold, nf } from "@/lib/utils";
import type { ViewState } from "@/server/views";
import { BulkBar, downloadExport } from "./bulk-bar";
import { COLUMNS, DEFAULT_COLUMN_ORDER, DEFAULT_PINNING, DEFAULT_VISIBILITY, type TableMeta } from "./columns";
import { AddFilterButton, FilterChips, SearchBox } from "./filter-bar";
import { LeadDrawer } from "./lead-drawer";
import { LeadsMap } from "./leads-map";
import { type Density, LeadsTable } from "./leads-table";
import { NewLeadDialog } from "./new-lead-dialog";
import { useDebounced, useFacets, useLeads } from "./use-leads";
import { ColumnsMenu, DensityMenu, type SavedView, SavedViews } from "./view-controls";

type Sel = { mode: "ids"; ids: Set<number> } | { mode: "all"; excluded: Set<number> };
const EMPTY_SEL: Sel = { mode: "ids", ids: new Set() };
const DEFAULT_SORT: SortingState = [{ id: "score", desc: true }];

interface Prefs {
  order: ColumnOrderState;
  visibility: VisibilityState;
  sizing: ColumnSizingState;
  pinning: ColumnPinningState;
  density: Density;
}

function loadPrefs(key: string): Partial<Prefs> {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<Prefs>;
  } catch {
    return {};
  }
}

export function LeadsExplorer({ defaultView = "table", title = "Leads" }: { defaultView?: "table" | "map"; title?: string } = {}) {
  const me = useSession();
  const canEdit = useCanEdit();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const prefsKey = `am:leads-prefs:${me.id}`;
  const { pais } = useCountry();
  // Filtros guardados por país: los de Canadá (provincias, Ley 25…) no aplican a Colombia
  const queryKey = `am:leads-query:${me.id}:${pais}`;
  const viewParam = params.get("vista");
  const view: "table" | "map" = viewParam === "mapa" ? "map" : viewParam === "tabla" ? "table" : defaultView;

  // ---------------- Estado de consulta ----------------
  const [filter, setFilter] = useState<LeadFilter>(EMPTY_FILTER);
  const [q, setQ] = useState("");
  const [sorting, setSorting] = useState<SortingState>(DEFAULT_SORT);
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<SavedView | null>(null);
  const [creating, setCreating] = useState(false);
  const debouncedQ = useDebounced(q, 160);

  // Filtros compartidos entre Leads y Mapa durante la sesión; ?provincia=XX tiene prioridad (enlaces del dashboard)
  const queryLoaded = useRef(false);
  useEffect(() => {
    const prov = params.get("provincia");
    const fParam = params.get("f");
    const qParam = params.get("q");
    const parsedF = fParam ? filterSchema.safeParse((() => { try { return JSON.parse(fParam); } catch { return null; } })()) : null;
    if (parsedF?.success || qParam) {
      setFilter(parsedF?.success ? { ...parsedF.data, conditions: parsedF.data.conditions.map((c, i) => ({ ...c, id: `url${i}` })) } : EMPTY_FILTER);
      setQ(qParam ?? "");
    } else if (prov) {
      setFilter({ conjunction: "and", conditions: [{ id: "prov", field: "provincia", op: "in", value: prov.split(",").slice(0, 40) }] });
    } else {
      try {
        const saved = JSON.parse(sessionStorage.getItem(queryKey) ?? "null") as { filter?: LeadFilter; q?: string } | null;
        if (saved?.filter) setFilter(saved.filter);
        if (saved?.q) setQ(saved.q);
      } catch {}
    }
    queryLoaded.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);
  useEffect(() => {
    if (!queryLoaded.current) return;
    try {
      sessionStorage.setItem(queryKey, JSON.stringify({ filter, q }));
    } catch {}
  }, [filter, q, queryKey]);

  // ---------------- Preferencias de tabla ----------------
  const [order, setOrder] = useState<ColumnOrderState>(DEFAULT_COLUMN_ORDER);
  const [visibility, setVisibility] = useState<VisibilityState>(DEFAULT_VISIBILITY);
  const [sizing, setSizing] = useState<ColumnSizingState>({});
  const [pinning, setPinning] = useState<ColumnPinningState>(DEFAULT_PINNING);
  const [density, setDensity] = useState<Density>("normal");
  const prefsLoaded = useRef(false);

  useEffect(() => {
    const p = loadPrefs(prefsKey);
    if (p.order) setOrder([...p.order.filter((c) => DEFAULT_COLUMN_ORDER.includes(c)), ...DEFAULT_COLUMN_ORDER.filter((c) => !p.order!.includes(c))]);
    if (p.visibility) setVisibility(p.visibility);
    if (p.sizing) setSizing(p.sizing);
    if (p.pinning) setPinning(p.pinning);
    if (p.density) setDensity(p.density);
    prefsLoaded.current = true;
  }, [prefsKey]);
  useEffect(() => {
    if (!prefsLoaded.current) return;
    try {
      localStorage.setItem(prefsKey, JSON.stringify({ order, visibility, sizing, pinning, density }));
    } catch {}
  }, [order, visibility, sizing, pinning, density, prefsKey]);

  // ---------------- Datos ----------------
  const sort = useMemo(
    () => sorting.map((s) => ({ id: (COLUMNS.find((c) => c.id === s.id)?.meta?.sortId ?? "score") as SortableColumn, desc: s.desc })),
    [sorting],
  );
  const queryInput = useMemo(() => ({ filter, q: debouncedQ, sort }), [filter, debouncedQ, sort]);
  const leads = useLeads(queryInput);
  const { data: facets } = useFacets();
  const rows = useMemo(() => leads.data?.pages.flatMap((p) => p.rows) ?? [], [leads.data]);
  const total = leads.data?.pages[0]?.total ?? 0;
  const ms = leads.data?.pages[0]?.ms ?? null;
  const terms = useMemo(() => fold(debouncedQ).split(/\s+/).filter(Boolean), [debouncedQ]);

  // ---------------- Selección ----------------
  const [sel, setSel] = useState<Sel>(EMPTY_SEL);
  const lastClicked = useRef<number | null>(null);
  useEffect(() => setSel(EMPTY_SEL), [queryInput]);

  const isSelected = useCallback((id: number) => (sel.mode === "all" ? !sel.excluded.has(id) : sel.ids.has(id)), [sel]);
  const selCount = sel.mode === "all" ? Math.max(0, total - sel.excluded.size) : sel.ids.size;

  const toggleSelected = useCallback(
    (id: number, shift: boolean) => {
      setSel((s) => {
        const idx = rows.findIndex((r) => r.id === id);
        const range = shift && lastClicked.current != null && idx >= 0 ? rows.slice(Math.min(idx, lastClicked.current), Math.max(idx, lastClicked.current) + 1).map((r) => r.id) : [id];
        lastClicked.current = idx;
        const target = !(s.mode === "all" ? !s.excluded.has(id) : s.ids.has(id));
        if (s.mode === "all") {
          const ex = new Set(s.excluded);
          range.forEach((r) => (target ? ex.delete(r) : ex.add(r)));
          return { mode: "all", excluded: ex };
        }
        const ids = new Set(s.ids);
        range.forEach((r) => (target ? ids.add(r) : ids.delete(r)));
        return { mode: "ids", ids };
      });
    },
    [rows],
  );

  const allState: boolean | "indeterminate" = selCount === 0 ? false : sel.mode === "all" && sel.excluded.size === 0 ? true : selCount >= rows.length && rows.length > 0 && sel.mode === "ids" && rows.every((r) => sel.ids.has(r.id)) ? true : "indeterminate";
  const toggleAll = useCallback(() => setSel((s) => (selCount > 0 ? EMPTY_SEL : { mode: "ids", ids: new Set(rows.map((r) => r.id)) })), [rows, selCount]);

  const selection: Selection | null =
    selCount === 0 ? null : sel.mode === "all" ? { mode: "filter", filter, q: debouncedQ, excludeIds: [...sel.excluded] } : { mode: "ids", ids: [...sel.ids] };

  // ---------------- Tabla ----------------
  const meta: TableMeta = { terms, facets, isSelected, toggleSelected, allState, toggleAll };
  const table = useReactTable({
    data: rows,
    columns: COLUMNS,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (r) => String(r.id),
    manualSorting: true,
    enableMultiSort: true,
    isMultiSortEvent: (e) => (e as MouseEvent).shiftKey,
    maxMultiSortColCount: 4,
    columnResizeMode: "onChange",
    enableColumnPinning: true,
    state: { sorting, columnOrder: order, columnVisibility: visibility, columnSizing: sizing, columnPinning: pinning },
    onSortingChange: (u) => setSorting((old) => {
      const next = typeof u === "function" ? u(old) : u;
      return next.length ? next : DEFAULT_SORT;
    }),
    onColumnOrderChange: setOrder,
    onColumnVisibilityChange: setVisibility,
    onColumnSizingChange: setSizing,
    onColumnPinningChange: setPinning,
    meta,
  });

  const reorder = useCallback((from: string, to: string) => {
    setOrder((o) => {
      const next = o.filter((c) => c !== from);
      next.splice(next.indexOf(to), 0, from);
      return next;
    });
  }, []);

  // ---------------- Ficha (URL ?lead=) ----------------
  const openId = params.get("lead") ? Number(params.get("lead")) : null;
  const setOpenId = useCallback(
    (id: number | null) => {
      const sp = new URLSearchParams(params.toString());
      if (id == null) sp.delete("lead");
      else sp.set("lead", String(id));
      router.replace(`${pathname}${sp.size ? `?${sp}` : ""}`, { scroll: false });
    },
    [params, pathname, router],
  );
  const navigate = useCallback(
    (dir: 1 | -1) => {
      const idx = rows.findIndex((r) => r.id === openId);
      const next = rows[idx + dir];
      if (next) setOpenId(next.id);
    },
    [rows, openId, setOpenId],
  );

  // ---------------- Vistas guardadas ----------------
  const currentState = useCallback(
    (): ViewState => ({ filter, q, sort: sorting, columns: { order, visibility, sizing, pinning: { left: pinning.left ?? [], right: pinning.right ?? [] } }, density }),
    [filter, q, sorting, order, visibility, sizing, pinning, density],
  );
  const applyView = (v: SavedView | null) => {
    setActiveView(v);
    if (!v) {
      setFilter(EMPTY_FILTER);
      setQ("");
      setSorting(DEFAULT_SORT);
      return;
    }
    const s = v.state;
    setFilter((s.filter as LeadFilter) ?? EMPTY_FILTER);
    setQ(s.q ?? "");
    setSorting(((s.sort as SortingState) ?? DEFAULT_SORT).length ? (s.sort as SortingState) : DEFAULT_SORT);
    if (s.columns?.order) setOrder(s.columns.order);
    if (s.columns?.visibility) setVisibility(s.columns.visibility);
    if (s.columns?.sizing) setSizing(s.columns.sizing);
    if (s.columns?.pinning) setPinning({ left: s.columns.pinning.left ?? [], right: s.columns.pinning.right ?? [] });
    if (s.density) setDensity(s.density);
  };
  const dirty = !!activeView && JSON.stringify([activeView.state.filter, activeView.state.q ?? "", activeView.state.sort]) !== JSON.stringify([filter, q, sorting]);

  // ---------------- Atajos ----------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      if (e.key === "/") {
        e.preventDefault();
        document.getElementById("leads-search")?.focus();
      } else if (e.key === "Escape" && openId == null && selCount > 0) {
        setSel(EMPTY_SEL);
      } else if (e.key.toLowerCase() === "n" && canEdit && !e.metaKey && !e.ctrlKey && !e.altKey && !document.querySelector("[role=dialog][data-state=open]")) {
        e.preventDefault();
        setCreating(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openId, selCount, canEdit]);

  const activeFilters = countActiveConditions(filter);
  const hasFilters = activeFilters > 0 || q.trim().length > 0;
  const allSelection: Selection = { mode: "filter", filter, q: debouncedQ, excludeIds: [] };

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-border bg-bg px-4 pt-3 md:px-6">
        <div className="flex flex-wrap items-center gap-2 pb-3">
          <h1 className="mr-1 text-[16px] font-medium">{title}</h1>
          <div role="radiogroup" aria-label="Vista" className="flex items-center rounded-lg border border-border bg-surface p-0.5">
            {([["table", "Tabla", Rows3], ["map", "Mapa", MapIcon]] as const).map(([v, label, Icon]) => (
              <button
                key={v}
                role="radio"
                aria-checked={view === v}
                onClick={() => {
                  const sp = new URLSearchParams(params.toString());
                  sp.set("vista", v === "map" ? "mapa" : "tabla");
                  router.replace(`${pathname}?${sp}`, { scroll: false });
                }}
                className={cn("flex h-6 items-center gap-1.5 rounded-md px-2 text-[12px] transition-colors", view === v ? "bg-surface-3 text-fg" : "text-fg-muted hover:text-fg")}
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            ))}
          </div>
          <SavedViews current={currentState} activeId={activeView?.id ?? null} onApply={applyView} dirty={dirty} />
          <div className="order-last flex w-full items-center gap-2 md:order-none md:ml-2 md:w-auto md:flex-1">
            <SearchBox value={q} onChange={setQ} total={leads.isLoading ? null : total} ms={ms} fetching={leads.isFetching && !leads.isFetchingNextPage} />
            <Kbd className="hidden lg:inline-flex">/</Kbd>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <AddFilterButton
              onAdd={(c) => {
                setLastAddedId(c.id ?? null);
                setFilter((f) => ({ ...f, conditions: [...f.conditions, c] }));
              }}
            />
            {view === "table" && <ColumnsMenu table={table} />}
            {view === "table" && <DensityMenu density={density} onChange={setDensity} />}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon-sm" variant="ghost" aria-label="Exportar resultados" title="Exportar resultados">
                  <Download />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => downloadExport(allSelection, "xlsx")}>Exportar {nf.format(total)} a Excel</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => downloadExport(allSelection, "csv")}>Exportar {nf.format(total)} a CSV</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {canEdit && (
              <Button size="sm" variant="primary" onClick={() => setCreating(true)} title="Nuevo lead (N)">
                <Plus />
                <span className="hidden sm:inline">Nuevo lead</span>
              </Button>
            )}
          </div>
        </div>
        {filter.conditions.length > 0 && (
          <div className="pb-3">
            <FilterChips
              filter={filter}
              facets={facets}
              lastAddedId={lastAddedId}
              onChange={(f) => {
                setLastAddedId(null);
                setFilter(f);
              }}
            />
          </div>
        )}
      </header>

      {view === "map" ? (
        <LeadsMap filter={filter} q={debouncedQ} onOpen={setOpenId} className="min-h-0 flex-1" />
      ) : (
      <LeadsTable
        table={table}
        density={density}
        loading={leads.isLoading}
        hasNextPage={!!leads.hasNextPage}
        fetchNextPage={leads.fetchNextPage}
        isFetchingNextPage={leads.isFetchingNextPage}
        onOpen={setOpenId}
        openId={openId}
        isSelected={isSelected}
        toggleSelected={toggleSelected}
        onReorder={reorder}
        hasFilters={hasFilters}
        onClearFilters={() => {
          setFilter(EMPTY_FILTER);
          setQ("");
        }}
        renderKey={`${terms.join(" ")}|${facets ? 1 : 0}|${sel.mode}`}
      />
      )}

      {view === "table" && <BulkBar
        count={selCount}
        selection={selection}
        facets={facets}
        canEdit={canEdit}
        total={total}
        allMatching={sel.mode === "all"}
        onSelectAllMatching={() => setSel({ mode: "all", excluded: new Set() })}
        onClear={() => setSel(EMPTY_SEL)}
      />}

      <LeadDrawer leadId={openId} onClose={() => setOpenId(null)} onNavigate={navigate} />
      {canEdit && <NewLeadDialog open={creating} onOpenChange={setCreating} onCreated={setOpenId} />}
    </div>
  );
}
