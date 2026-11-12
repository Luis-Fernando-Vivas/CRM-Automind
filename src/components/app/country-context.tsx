"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, Fragment, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { COUNTRIES, COUNTRY_META, type CountryMeta, PAIS_COOKIE, type Pais } from "@/lib/country";
import { cn } from "@/lib/utils";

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

/** Selector Canadá / Colombia de la barra lateral. */
export function CountrySwitcher({ collapsed }: { collapsed?: boolean }) {
  const { pais, setPais } = useCountry();
  if (collapsed) {
    const next = COUNTRIES[(COUNTRIES.indexOf(pais) + 1) % COUNTRIES.length]!;
    return (
      <button
        onClick={() => setPais(next)}
        aria-label={`País: ${COUNTRY_META[pais].name}. Cambiar a ${COUNTRY_META[next].name}`}
        title={`Cambiar a ${COUNTRY_META[next].name}`}
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface font-mono text-[12px] text-fg transition-colors hover:border-border-strong"
      >
        {pais}
      </button>
    );
  }
  return (
    <div role="radiogroup" aria-label="País" className="grid grid-cols-2 rounded-lg border border-border bg-surface p-0.5">
      {COUNTRIES.map((c) => (
        <button
          key={c}
          role="radio"
          aria-checked={pais === c}
          onClick={() => setPais(c)}
          className={cn(
            "flex h-7 items-center justify-center gap-1.5 rounded-md px-2 text-[13px] transition-colors",
            pais === c ? "bg-surface-3 text-fg" : "text-fg-muted hover:text-fg",
          )}
        >
          <span className={cn("font-mono text-[11px]", pais === c ? "text-fg-muted" : "text-fg-subtle")}>{c}</span>
          {COUNTRY_META[c].name}
        </button>
      ))}
    </div>
  );
}
