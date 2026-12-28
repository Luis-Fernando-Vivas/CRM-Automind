"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, Fragment, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { OptionList } from "@/components/leads/option-list";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/primitives";
import { COUNTRIES, COUNTRY_META, type CountryMeta, DEFAULT_OTHER, isPais, OTHER_COUNTRIES, PAIS_COOKIE, type Pais } from "@/lib/country";
import { api, cn } from "@/lib/utils";
import type { UsedCountry } from "@/server/leads/queries";

interface CountryState {
  pais: Pais;
  meta: CountryMeta;
  setPais: (p: Pais) => void;
}

const CountryContext = createContext<CountryState | null>(null);

/**
 * País activo de toda la interfaz. Lo puede cambiar cualquier usuario; se guarda en una cookie
 * que leen las rutas de la API, así que cada consulta llega ya acotada al país.
 */
export function CountryProvider({ initial, children }: { initial: Pais; children: ReactNode }) {
  const [pais, setState] = useState<Pais>(initial);
  const qc = useQueryClient();
  const router = useRouter();

  const setPais = useCallback(
    (p: Pais) => {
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

  const value = useMemo(() => ({ pais, meta: COUNTRY_META[pais], setPais }), [pais, setPais]);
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

/** Último país elegido dentro de "Otros" en este navegador. */
function lastOther(): Pais {
  try {
    const v = localStorage.getItem(LAST_OTHER_KEY);
    if (isPais(v) && v !== "CA") return v;
  } catch {}
  return DEFAULT_OTHER;
}

/** Lista de países con leads; el botón del pie la amplía a todos para poder empezar uno nuevo. */
function CountryList({ countries, onChoose }: { countries: Pais[]; onChoose: (p: Pais) => void }) {
  const { pais } = useCountry();
  const { data: used, isLoading, isError } = useUsedCountries();
  const [all, setAll] = useState(false);
  const counts = new Map(used?.map((u) => [u.pais, u.count]));
  // Si no se pudo cargar la lista, es mejor ofrecer todos que ninguno
  const showAll = all || isError;
  const visible = showAll ? countries : countries.filter((c) => c === pais || counts.has(c));
  return (
    <OptionList
      multi={false}
      placeholder={showAll ? "Buscar en todos los países…" : "Buscar país…"}
      emptyText={isLoading ? "Cargando…" : showAll ? "Sin resultados" : "Ningún país con leads coincide"}
      options={visible.map((c) => ({ value: c, label: COUNTRY_META[c].name, hint: c, count: counts.get(c) ?? undefined }))}
      selected={[pais]}
      onChange={(v) => isPais(v[0]) && onChoose(v[0])}
      footer={
        !isError && (
          <button
            type="button"
            onClick={() => setAll((a) => !a)}
            // El Intro de este botón no debe elegir el país resaltado en la lista
            onKeyDown={(e) => e.stopPropagation()}
            className="flex h-8 w-full items-center rounded-md px-2 text-left text-[13px] text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            {all ? "Ver solo los países agregados" : "Ver todos los países"}
          </button>
        )
      }
    />
  );
}

/** Selector de la barra lateral: Canadá u Otros y, dentro de Otros, el país. */
export function CountrySwitcher({ collapsed }: { collapsed?: boolean }) {
  const { pais, meta, setPais } = useCountry();
  const [open, setOpen] = useState(false);
  const other = pais !== "CA";

  const choose = (p: Pais) => {
    if (p !== "CA") {
      try {
        localStorage.setItem(LAST_OTHER_KEY, p);
      } catch {}
    }
    setOpen(false);
    setPais(p);
  };
  const picker = (countries: Pais[]) => (
    <PopoverContent className="p-0">
      <CountryList countries={countries} onChoose={choose} />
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
            {pais}
          </button>
        </PopoverTrigger>
        {picker(COUNTRIES)}
      </Popover>
    );
  }
  return (
    <div className="space-y-1.5">
      <div role="radiogroup" aria-label="Sección" className="grid grid-cols-2 rounded-lg border border-border bg-surface p-0.5">
        {[
          { label: "Canadá", active: !other, go: () => choose("CA") },
          { label: "Otros", active: other, go: () => !other && choose(lastOther()) },
        ].map((o) => (
          <button
            key={o.label}
            role="radio"
            aria-checked={o.active}
            onClick={o.go}
            className={cn("flex h-7 items-center justify-center rounded-md px-2 text-[13px] transition-colors", o.active ? "bg-surface-3 text-fg" : "text-fg-muted hover:text-fg")}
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
          {picker(OTHER_COUNTRIES)}
        </Popover>
      )}
    </div>
  );
}
