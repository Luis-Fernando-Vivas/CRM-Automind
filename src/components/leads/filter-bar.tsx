"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ListFilter, Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useCountry } from "@/components/app/country-context";
import { ALL } from "@/lib/country";
import { Button } from "@/components/ui/button";
import { Input, Popover, PopoverContent, PopoverTrigger } from "@/components/ui/primitives";
import {
  type Condition,
  FILTER_FIELDS,
  type FilterField,
  isConditionComplete,
  isGroup,
  type LeadFilter,
  OPERATOR_LABELS,
  OPERATORS,
} from "@/lib/leads/filters";
import { motionFast } from "@/lib/motion";
import { cn, fold, nf } from "@/lib/utils";
import { FIELD_GROUPS, labelForValue, optionsFor } from "./filter-options";
import { OptionList } from "./option-list";
import type { Facets } from "./use-leads";

/** Nombre del campo en la interfaz: "Provincia" en Canadá, "Departamento" en Colombia. */
function useFieldLabel() {
  const { meta } = useCountry();
  return (f: FilterField) => (f === "provincia" ? meta.region : FILTER_FIELDS[f].label);
}

let uid = 0;
const newId = () => `c${Date.now().toString(36)}${(uid++).toString(36)}`;

function defaultCondition(field: FilterField): Condition {
  const kind = FILTER_FIELDS[field].kind;
  if (kind === "bool") return { id: newId(), field, op: "is_true" };
  if (kind === "range") return { id: newId(), field, op: "between", value: [null, null] };
  if (kind === "array") return { id: newId(), field, op: "any", value: [] };
  if (kind === "date") return { id: newId(), field, op: "within_days", value: 30 };
  return { id: newId(), field, op: "in", value: [] };
}

/* ------------------------------ Selector de campo ------------------------------ */
export function AddFilterButton({ onAdd, compact }: { onAdd: (c: Condition) => void; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const label = useFieldLabel();
  const { pais } = useCountry();
  // País solo tiene sentido en "Todos"; la provincia, solo dentro de un país
  const hidden: FilterField = pais === ALL ? "provincia" : "pais";
  const groups = useMemo(() => {
    const f = fold(q);
    return FIELD_GROUPS.map((g) => ({ ...g, fields: g.fields.filter((x) => x !== hidden).filter((x) => !f || fold(label(x)).includes(f)) })).filter((g) => g.fields.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <Popover open={open} onOpenChange={(o) => (setOpen(o), o || setQ(""))}>
      <PopoverTrigger asChild>
        {compact ? (
          <Button variant="ghost" size="xs" aria-label="Añadir filtro">
            <Plus />
          </Button>
        ) : (
          <Button size="sm">
            <ListFilter /> Filtrar
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" onCloseAutoFocus={(e) => e.preventDefault()}>
        <div className="flex items-center gap-2 border-b border-border px-2.5">
          <Search className="size-3.5 text-fg-subtle" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar por…" aria-label="Buscar campo" className="h-9 w-full bg-transparent text-[13px] outline-none focus-visible:outline-none" />
        </div>
        <div className="max-h-80 overflow-y-auto p-1 scrollbar-thin">
          {groups.map((g) => (
            <div key={g.label}>
              <div className="px-2 pb-1 pt-2 text-[12px] text-fg-subtle">{g.label}</div>
              {g.fields.map((f) => (
                <button
                  key={f}
                  onClick={() => {
                    onAdd(defaultCondition(f));
                    setOpen(false);
                    setQ("");
                  }}
                  className="flex h-8 w-full items-center rounded-md px-2 text-left text-[13px] hover:bg-surface-2 focus-visible:bg-surface-2"
                >
                  {label(f)}
                </button>
              ))}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------ Chip de condición ------------------------------ */
function summarize(c: Condition, facets: Facets | undefined): string {
  const kind = FILTER_FIELDS[c.field].kind;
  if (kind === "bool") return c.op === "is_true" ? "sí" : "no";
  if (c.op === "is_empty") return "vacío";
  if (c.op === "not_empty") return "con valor";
  if (kind === "range") {
    const [a, b] = Array.isArray(c.value) ? c.value : [c.value, null];
    if (c.op === "gte") return `≥ ${a ?? "…"}`;
    if (c.op === "lte") return `≤ ${a ?? "…"}`;
    if (a != null && b != null) return `${a} – ${b}`;
    if (a != null) return `≥ ${a}`;
    if (b != null) return `≤ ${b}`;
    return "…";
  }
  if (kind === "date") {
    const v = Array.isArray(c.value) ? c.value[0] : c.value;
    if (c.op === "within_days") return `últimos ${v} días`;
    if (c.op === "older_than_days") return `hace +${v} días`;
    return `${OPERATOR_LABELS[c.op]} ${v ?? "…"}`;
  }
  const vals = Array.isArray(c.value) ? c.value.map(String) : c.value != null ? [String(c.value)] : [];
  if (!vals.length) return "…";
  const first = labelForValue(c.field, vals[0]!, facets);
  return vals.length === 1 ? first : `${first} +${vals.length - 1}`;
}

function ConditionEditor({ c, onChange, facets }: { c: Condition; onChange: (c: Condition) => void; facets: Facets | undefined }) {
  const kind = FILTER_FIELDS[c.field].kind;
  const ops = OPERATORS[kind] as readonly string[];
  const opBar = (
    <div className="flex flex-wrap gap-1 border-b border-border p-1.5">
      {ops.map((op) => (
        <button
          key={op}
          onClick={() => onChange({ ...c, op })}
          className={cn("h-6 rounded-md px-2 text-[12px] transition-colors", c.op === op ? "bg-accent-soft text-accent-soft-fg" : "text-fg-muted hover:bg-surface-2")}
        >
          {OPERATOR_LABELS[op]}
        </button>
      ))}
    </div>
  );

  if (kind === "bool") return <div className="w-56">{opBar}</div>;

  const needsValue = !["is_empty", "not_empty"].includes(c.op);

  if (kind === "range") {
    const [a, b] = Array.isArray(c.value) ? (c.value as (number | null)[]) : [null, null];
    const num = (s: string) => (s === "" ? null : Number(s));
    return (
      <div className="w-64">
        {opBar}
        {needsValue && (
          <div className="flex items-center gap-2 p-2.5">
            <Input type="number" inputMode="decimal" aria-label="Mínimo" placeholder={c.op === "lte" ? "Máximo" : "Mínimo"} value={a ?? ""} onChange={(e) => onChange({ ...c, value: [num(e.target.value), b ?? null] })} autoFocus />
            {c.op === "between" && (
              <>
                <span className="text-fg-subtle">–</span>
                <Input type="number" inputMode="decimal" aria-label="Máximo" placeholder="Máximo" value={b ?? ""} onChange={(e) => onChange({ ...c, value: [a ?? null, num(e.target.value)] })} />
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  if (kind === "date") {
    const v = Array.isArray(c.value) ? c.value[0] : c.value;
    const isDays = c.op === "within_days" || c.op === "older_than_days";
    return (
      <div className="w-72">
        {opBar}
        {needsValue && (
          <div className="p-2.5">
            {isDays ? (
              <Input type="number" min={1} aria-label="Días" value={v ?? ""} onChange={(e) => onChange({ ...c, value: e.target.value === "" ? null : Number(e.target.value) })} autoFocus />
            ) : (
              <Input type="date" aria-label="Fecha" value={typeof v === "string" ? v.slice(0, 10) : ""} onChange={(e) => onChange({ ...c, value: e.target.value })} autoFocus />
            )}
          </div>
        )}
      </div>
    );
  }

  const selected = Array.isArray(c.value) ? c.value.map(String) : [];
  return (
    <div>
      {opBar}
      {needsValue && <OptionList options={optionsFor(c.field, facets)} selected={selected} onChange={(values) => onChange({ ...c, value: values })} placeholder={`Buscar ${FILTER_FIELDS[c.field].label.toLowerCase()}…`} />}
    </div>
  );
}

function ConditionChip({ c, onChange, onRemove, facets, defaultOpen }: { c: Condition; onChange: (c: Condition) => void; onRemove: () => void; facets: Facets | undefined; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(false);
  // Se abre un frame después de montarse para no competir con el cierre del menú "Filtrar"
  useEffect(() => {
    if (!defaultOpen) return;
    const t = window.setTimeout(() => setOpen(true), 60);
    return () => window.clearTimeout(t);
  }, [defaultOpen]);
  const complete = isConditionComplete(c);
  const kind = FILTER_FIELDS[c.field].kind;
  const label = useFieldLabel();
  return (
    <motion.div
      layout
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={motionFast}
      className={cn("flex h-7 items-center overflow-hidden rounded-lg border bg-surface text-[12px] shadow-sm", complete ? "border-border" : "border-dashed border-border-strong")}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button className="flex h-full items-center gap-1 pl-2.5 pr-2 hover:bg-surface-2">
            <span className="text-fg-muted">{label(c.field)}</span>
            {kind !== "bool" && <span className="text-fg-subtle">{OPERATOR_LABELS[c.op]}</span>}
            <span className="max-w-48 truncate font-medium">{summarize(c, facets)}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent className="p-0">
          <ConditionEditor c={c} onChange={onChange} facets={facets} />
        </PopoverContent>
      </Popover>
      <button onClick={onRemove} aria-label={`Quitar filtro ${label(c.field)}`} className="flex h-full items-center border-l border-border px-1.5 text-fg-subtle hover:bg-surface-2 hover:text-fg">
        <X className="size-3.5" />
      </button>
    </motion.div>
  );
}

/* --------------------------------- Barra --------------------------------- */
export function FilterChips({ filter, onChange, facets, lastAddedId }: { filter: LeadFilter; onChange: (f: LeadFilter) => void; facets: Facets | undefined; lastAddedId: string | null }) {
  const conds = filter.conditions;
  if (!conds.length) return null;

  const update = (idx: number, c: Condition) => onChange({ ...filter, conditions: conds.map((x, i) => (i === idx ? c : x)) });
  const remove = (idx: number) => onChange({ ...filter, conditions: conds.filter((_, i) => i !== idx) });
  const toggleConj = () => onChange({ ...filter, conjunction: filter.conjunction === "and" ? "or" : "and" });

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <AnimatePresence initial={false} mode="popLayout">
        {conds.map((c, i) => (
          <motion.div key={c.id ?? i} layout className="flex items-center gap-1.5">
            {i > 0 && (
              <button
                onClick={toggleConj}
                title="Cambiar entre Y / O"
                className="h-5 rounded-[5px] px-1.5 font-mono text-[11px] text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg"
              >
                {filter.conjunction === "and" ? "y" : "o"}
              </button>
            )}
            {isGroup(c) ? (
              <span className="rounded-lg border border-border px-2 py-1 text-[12px] text-fg-muted">Grupo ({c.conditions.length})</span>
            ) : (
              <ConditionChip c={c} facets={facets} defaultOpen={c.id === lastAddedId && FILTER_FIELDS[c.field].kind !== "bool"} onChange={(nc) => update(i, nc)} onRemove={() => remove(i)} />
            )}
          </motion.div>
        ))}
      </AnimatePresence>
      <AddFilterButton compact onAdd={(c) => onChange({ ...filter, conditions: [...conds, c] })} />
      <Button variant="ghost" size="xs" onClick={() => onChange({ conjunction: "and", conditions: [] })}>
        Limpiar
      </Button>
    </div>
  );
}

export function SearchBox({ value, onChange, total, ms, fetching }: { value: string; onChange: (v: string) => void; total: number | null; ms: number | null; fetching: boolean }) {
  return (
    <div className="relative min-w-0 flex-1 md:max-w-md">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle" />
      <Input
        id="leads-search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Buscar"
        aria-label="Buscar leads"
        className="h-8 pl-8 pr-24"
        onKeyDown={(e) => e.key === "Escape" && onChange("")}
      />
      <span className="pointer-events-none absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5 text-[11px] text-fg-subtle tabular" aria-live="polite">
        {fetching && <span className="size-1.5 animate-pulse rounded-full bg-accent" />}
        {total != null && `${nf.format(total)}`}
        {ms != null && <span className="hidden sm:inline">· {ms} ms</span>}
      </span>
    </div>
  );
}
