"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Globe2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, Fragment, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { OptionList } from "@/components/leads/option-list";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/primitives";
import { ALL, COUNTRY_META, type CountryMeta, DEFAULT_OTHER, isPais, OTHER_COUNTRIES, PAIS_COOKIE, type Pais, type Scope, scopeMeta } from "@/lib/country";
import { api, cn } from "@/lib/utils";
import type { UsedCountry } from "@/server/leads/queries";

interface CountryState {
  /** País activo, o ALL si se ven todos a la vez. */
  pais: Scope;
  meta: CountryMeta;
  setPais: (p: Scope) => void;
}

const CountryContext = createContext<CountryState | null>(null);

/**
 * País activo de toda la interfaz. Lo puede cambiar cualquier usuario; se guarda en una cookie
 * que leen las rutas de la API, así que cada consulta llega ya acotada al país.
 */
export function CountryProvider({ initial, children }: { initial: Scope; children: ReactNode }) {
  const [pais, setState] = useState<Scope>(initial);
  const qc = useQueryClient();
  const router = useRouter();

  const setPais = useCallback(
    (p: Scope) => {
      if (p === pais) return;
      document.cookie = `${PAIS_COOKIE}=${p}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
      // Todo lo cacheado pertenece al país anterior
      qc.cancelQueries();
      qc.clear();
      // Los filtros de la URL (?provincia=QC, ?f=…, ?lead=…) son del país anterior
      if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
      setState(p);
      router.refresh();
    },
    [pais, qc, router],
  );

  const value = useMemo(() => ({ pais, meta: scopeMeta(pais), setPais }), [pais, setPais]);
  // La key remonta las vistas: filtros, selección y borradores no pasan de un país a otro
  return (
    <CountryContext.Provider value={value}>
      <Fragment key={pais}>{children}</Fragment>
    </CountryContext.Provider>
  );
}

export function useCountry(): CountryState {
  const c = useContext(CountryContext);
  if (!c) throw new Error("useCountry fuera de CountryProvider");
  return c;
}

/** Países que ya tienen leads. Se invalida ("countries") al crear, editar o importar. */
export function useUsedCountries() {
  return useQuery({ queryKey: ["countries"], queryFn: () => api<UsedCountry[]>("/api/countries"), staleTime: 60_000 });
}

const LAST_OTHER_KEY = "am:otro-pais";

/** País que abre "Otros": el último elegido en este navegador, si sigue teniendo leads. */
function lastOther(used: UsedCountry[] | undefined): Pais {
  const others: Pais[] | undefined = used?.map((u) => u.pais).filter((p) => p !== "CA");
  try {
    const v = localStorage.getItem(LAST_OTHER_KEY);
    if (isPais(v) && v !== "CA" && (!others || others.includes(v))) return v;
  } catch {}
  return !others?.length || others.includes(DEFAULT_OTHER) ? DEFAULT_OTHER : others[0]!;
}

/** Selector de la barra lateral: Canadá, Otros (y dentro, el país) o Todos juntos. */
export function CountrySwitcher({ collapsed }: { collapsed?: boolean }) {
  const { pais, meta, setPais } = useCountry();
  const { data: used, isLoading } = useUsedCountries();
  const [open, setOpen] = useState(false);
  const other = pais !== "CA" && pais !== ALL;

  const choose = (p: Scope) => {
    if (p !== "CA" && p !== ALL) {
      try {
        localStorage.setItem(LAST_OTHER_KEY, p);
      } catch {}
    }
    setOpen(false);
    setPais(p);
  };

  // Solo países con leads (y el que se está viendo). Uno nuevo se añade creando o importando un lead.
  const counts = new Map(used?.map((u) => [u.pais, u.count]));
  const others = OTHER_COUNTRIES.filter((c) => c === pais || counts.has(c));
  const countryOption = (c: Pais) => ({ value: c as string, label: COUNTRY_META[c].name, hint: c as string, count: counts.get(c) ?? undefined });
  const picker = (options: ReturnType<typeof countryOption>[]) => (
    <PopoverContent className="p-0">
      <OptionList
        multi={false}
        placeholder="Buscar país…"
        emptyText={isLoading ? "Cargando…" : "Ningún país con leads coincide"}
        options={options}
        selected={[pais]}
        onChange={([v]) => (v === ALL || isPais(v)) && choose(v)}
      />
    </PopoverContent>
  );

  if (collapsed) {
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            aria-label={`País: ${meta.name}. Cambiar`}
            title={`País: ${meta.name}`}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface font-mono text-[12px] text-fg transition-colors hover:border-border-strong"
          >
            {pais === ALL ? <Globe2 className="size-4" /> : pais}
          </button>
        </PopoverTrigger>
        {picker([{ value: ALL, label: meta.code === ALL ? meta.name : "Todos los países", hint: "", count: undefined }, countryOption("CA"), ...others.map(countryOption)])}
      </Popover>
    );
  }
  return (
    <div className="space-y-1.5">
      <div role="radiogroup" aria-label="Sección" className="grid grid-cols-3 rounded-lg border border-border bg-surface p-0.5">
        {[
          { label: "Canadá", active: pais === "CA", go: () => choose("CA") },
          { label: "Otros", active: other, go: () => !other && choose(lastOther(used)) },
          { label: "Todos", active: pais === ALL, go: () => choose(ALL) },
        ].map((o) => (
          <button
            key={o.label}
            role="radio"
            aria-checked={o.active}
            onClick={o.go}
            className={cn("flex h-7 items-center justify-center rounded-md px-1 text-[13px] transition-colors", o.active ? "bg-surface-3 text-fg" : "text-fg-muted hover:text-fg")}
          >
            {o.label}
          </button>
        ))}
      </div>
      {other && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              aria-label={`País: ${meta.name}. Cambiar`}
              className="flex h-8 w-full items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-[13px] text-fg transition-colors hover:border-border-strong"
            >
              <span className="font-mono text-[11px] text-fg-muted">{pais}</span>
              <span className="min-w-0 flex-1 truncate text-left">{meta.name}</span>
              <ChevronDown className="size-3.5 shrink-0 text-fg-subtle" />
            </button>
          </PopoverTrigger>
          {picker(others.map(countryOption))}
        </Popover>
      )}
    </div>
  );
}
