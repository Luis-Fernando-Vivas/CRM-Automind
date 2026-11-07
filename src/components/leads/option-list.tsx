"use client";

import { Check, Search } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Dot } from "@/components/ui/primitives";
import { cn, fold, nf } from "@/lib/utils";

export interface Option {
  value: string;
  label: string;
  count?: number;
  color?: string;
  group?: string;
  hint?: string;
}

const MAX_RENDER = 300;

/** Lista de opciones con búsqueda, multi-selección y navegación por teclado. */
export function OptionList({
  options,
  selected,
  onChange,
  multi = true,
  placeholder = "Buscar…",
  autoFocus = true,
  emptyText = "Sin resultados",
  footer,
}: {
  options: Option[];
  selected: string[];
  onChange: (values: string[]) => void;
  multi?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  emptyText?: string;
  footer?: React.ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const sel = useMemo(() => new Set(selected), [selected]);

  const filtered = useMemo(() => {
    const q = fold(query.trim());
    const base = q ? options.filter((o) => fold(o.label).includes(q) || fold(o.value).includes(q) || (o.group && fold(o.group).includes(q))) : options;
    // Seleccionados primero cuando no se busca
    return q ? base : [...base.filter((o) => sel.has(o.value)), ...base.filter((o) => !sel.has(o.value))];
  }, [options, query, sel]);
  const visible = filtered.slice(0, MAX_RENDER);

  const toggle = (v: string) => {
    if (!multi) return onChange([v]);
    onChange(sel.has(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(visible.length - 1, a + 1));
      listRef.current?.querySelector(`[data-idx="${Math.min(visible.length - 1, active + 1)}"]`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
      listRef.current?.querySelector(`[data-idx="${Math.max(0, active - 1)}"]`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const o = visible[active];
      if (o) toggle(o.value);
    }
  };

  let lastGroup: string | undefined;
  return (
    <div className="flex w-72 flex-col" onKeyDown={onKeyDown}>
      <div className="flex items-center gap-2 border-b border-border px-2.5">
        <Search className="size-3.5 shrink-0 text-fg-subtle" />
        <input
          autoFocus={autoFocus}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="h-9 w-full bg-transparent text-[13px] outline-none placeholder:text-fg-subtle focus-visible:outline-none"
        />
        {multi && selected.length > 0 && (
          <button onClick={() => onChange([])} className="shrink-0 text-[11px] text-fg-subtle hover:text-fg">
            Limpiar
          </button>
        )}
      </div>
      <div ref={listRef} role="listbox" aria-multiselectable={multi} className="max-h-72 overflow-y-auto p-1 scrollbar-thin">
        {visible.length === 0 && <p className="px-2 py-6 text-center text-[12px] text-fg-subtle">{emptyText}</p>}
        {visible.map((o, i) => {
          const header = o.group && o.group !== lastGroup ? o.group : null;
          lastGroup = o.group;
          const isSel = sel.has(o.value);
          return (
            <div key={o.value}>
              {header && !query && <div className="px-2 pb-1 pt-2 text-[12px] text-fg-subtle">{header}</div>}
              <button
                type="button"
                role="option"
                aria-selected={isSel}
                data-idx={i}
                onMouseEnter={() => setActive(i)}
                onClick={() => toggle(o.value)}
                className={cn("flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors", i === active && "bg-surface-2")}
              >
                <span className={cn("flex size-4 shrink-0 items-center justify-center rounded border transition-colors", isSel ? "border-accent bg-accent text-accent-fg" : "border-border-strong", !multi && "rounded-full")}>
                  {isSel && <Check className="size-3" strokeWidth={3} />}
                </span>
                {o.color && <Dot color={o.color} />}
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {o.hint && <span className="shrink-0 text-[11px] text-fg-subtle">{o.hint}</span>}
                {o.count != null && <span className="tabular shrink-0 text-[11px] text-fg-subtle">{nf.format(o.count)}</span>}
              </button>
            </div>
          );
        })}
        {filtered.length > MAX_RENDER && <p className="px-2 py-2 text-center text-[11px] text-fg-subtle">Mostrando {MAX_RENDER} de {nf.format(filtered.length)} — escribe para afinar</p>}
      </div>
      {footer && <div className="border-t border-border p-1.5">{footer}</div>}
    </div>
  );
}
