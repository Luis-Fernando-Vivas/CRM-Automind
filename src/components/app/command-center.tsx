"use client";

import { useQuery } from "@tanstack/react-query";
import { Command } from "cmdk";
import {
  ArrowRight,
  CalendarDays,
  Flame,
  Globe2,
  Inbox,
  KanbanSquare,
  Keyboard,
  LayoutDashboard,
  LogOut,
  Map,
  MoonStar,
  Search,
  Settings,
  ShieldAlert,
  Upload,
  Users,
} from "lucide-react";
import { Dialog } from "radix-ui";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ScoreBadge } from "@/components/leads/cells";
import { useDebounced } from "@/components/leads/use-leads";
import { Kbd } from "@/components/ui/primitives";
import { COUNTRIES, COUNTRY_META, type Pais } from "@/lib/country";
import type { LeadFilter } from "@/lib/leads/filters";
import { api } from "@/lib/utils";
import type { LeadListRow } from "@/server/leads/queries";
import { useCountry, useUsedCountries } from "./country-context";
import { useSession } from "./session-context";
import { isTyping } from "./sidebar";
import { useToggleTheme } from "./theme-toggle";

export const OPEN_PALETTE_EVENT = "am:open-palette";
export const OPEN_SHORTCUTS_EVENT = "am:open-shortcuts";

/** Enlace al explorador con un filtro precargado (?f=JSON). */
export function leadsHref(filter: LeadFilter, view?: "mapa"): string {
  return `/leads?f=${encodeURIComponent(JSON.stringify(filter))}${view ? `&vista=${view}` : ""}`;
}

type QuickFilter = { label: string; icon: typeof Flame; filter: LeadFilter; only?: Pais };
const QUICK_FILTERS: QuickFilter[] = [
  {
    label: "Leads calientes con teléfono",
    icon: Flame,
    filter: { conjunction: "and", conditions: [{ field: "score", op: "gte", value: [70, null] }, { field: "has_phone", op: "is_true" }] },
  },
  {
    label: "Rastreadores sin aviso de cookies",
    icon: ShieldAlert,
    filter: { conjunction: "and", conditions: [{ field: "problemas", op: "any", value: ["rastreadores_sin_aviso"] }] },
  },
  {
    label: "Fallo de privacidad en Quebec (Ley 25)",
    icon: ShieldAlert,
    only: "CA",
    filter: { conjunction: "and", conditions: [{ field: "provincia", op: "in", value: ["QC"] }, { field: "tipo_lead", op: "in", value: ["fallo_privacidad"] }] },
  },
  {
    label: "Sin política de tratamiento de datos (Ley 1581)",
    icon: ShieldAlert,
    only: "CO",
    filter: { conjunction: "and", conditions: [{ field: "problemas", op: "any", value: ["sin_politica_tratamiento"] }] },
  },
  {
    label: "Fallo de privacidad en Bogotá",
    icon: ShieldAlert,
    only: "CO",
    filter: { conjunction: "and", conditions: [{ field: "provincia", op: "in", value: ["DC"] }, { field: "tipo_lead", op: "in", value: ["fallo_privacidad"] }] },
  },
  {
    label: "Duplicados probables por revisar",
    icon: Users,
    filter: { conjunction: "and", conditions: [{ field: "duplicate", op: "is_true" }] },
  },
];

const GOTO: Record<string, string> = { d: "/", l: "/leads", s: "/seguimiento", m: "/mapa", i: "/importar", a: "/ajustes", h: "/seguimiento?view=hoy" };

export const SHORTCUTS: { group: string; items: { keys: string[]; label: string }[] }[] = [
  {
    group: "General",
    items: [
      { keys: ["Ctrl", "K"], label: "Paleta de comandos (también ⌘ K)" },
      { keys: ["?"], label: "Mostrar esta ayuda" },
      { keys: ["T"], label: "Cambiar entre tema claro y oscuro" },
      { keys: ["["], label: "Contraer o expandir la barra lateral" },
    ],
  },
  {
    group: "Ir a",
    items: [
      { keys: ["G", "D"], label: "Dashboard" },
      { keys: ["G", "L"], label: "Leads" },
      { keys: ["G", "S"], label: "Seguimiento" },
      { keys: ["G", "H"], label: "Bandeja Hoy" },
      { keys: ["G", "M"], label: "Mapa" },
      { keys: ["G", "I"], label: "Importar" },
      { keys: ["G", "A"], label: "Ajustes" },
    ],
  },
  {
    group: "Leads",
    items: [
      { keys: ["/"], label: "Buscar" },
      { keys: ["N"], label: "Nuevo lead" },
      { keys: ["↑", "↓"], label: "Moverse por las filas (también J, K)" },
      { keys: ["Enter"], label: "Abrir la ficha del lead" },
      { keys: ["X"], label: "Seleccionar la fila (Mayús para un rango)" },
      { keys: ["Esc"], label: "Cerrar la ficha o quitar la selección" },
    ],
  },
  {
    group: "Ficha y tablero",
    items: [
      { keys: ["Alt", "↑"], label: "Lead anterior" },
      { keys: ["Alt", "↓"], label: "Lead siguiente" },
      { keys: ["Ctrl", "Enter"], label: "Guardar nota o contacto" },
      { keys: ["Espacio"], label: "Coger o soltar una tarjeta del Kanban con el teclado" },
    ],
  },
];

function Item({ children, onSelect, value, icon, hint }: { children: ReactNode; onSelect: () => void; value: string; icon?: ReactNode; hint?: ReactNode }) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="flex h-10 cursor-default items-center gap-3 rounded-lg px-3 text-[14px] text-fg outline-none data-[selected=true]:bg-surface-2 [&_svg]:size-4 [&_svg]:text-fg-muted"
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint}
    </Command.Item>
  );
}

function Group({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <Command.Group heading={heading} className="px-2 pb-2 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[12px] [&_[cmdk-group-heading]]:text-fg-subtle">
      {children}
    </Command.Group>
  );
}

export function CommandCenter() {
  const router = useRouter();
  const me = useSession();
  const { pais, meta, setPais } = useCountry();
  const { data: usedCountries } = useUsedCountries();
  const toggleTheme = useToggleTheme();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim(), 140);
  const gPressed = useRef<number>(0);

  const leads = useQuery({
    queryKey: ["palette-leads", q],
    enabled: open && q.length >= 2,
    queryFn: ({ signal }) => api<{ rows: LeadListRow[]; total: number }>("/api/leads/query", { method: "POST", json: { q, limit: 8, sort: [{ id: "score", desc: true }] }, signal }),
    staleTime: 30_000,
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("[role=dialog][data-state=open]")) return;
      if (e.key === "?") {
        e.preventDefault();
        setHelp(true);
      } else if (e.key.toLowerCase() === "t" && !e.shiftKey) {
        toggleTheme();
      } else if (e.key.toLowerCase() === "g") {
        gPressed.current = Date.now();
      } else if (Date.now() - gPressed.current < 1200 && GOTO[e.key.toLowerCase()]) {
        gPressed.current = 0;
        if (e.key.toLowerCase() === "i" && me.role !== "admin") return;
        router.push(GOTO[e.key.toLowerCase()]!);
      }
    };
    const openPalette = () => setOpen(true);
    const openHelp = () => setHelp(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, openPalette);
    window.addEventListener(OPEN_SHORTCUTS_EVENT, openHelp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, openPalette);
      window.removeEventListener(OPEN_SHORTCUTS_EVENT, openHelp);
    };
  }, [router, toggleTheme, me.role]);

  const run = (fn: () => void) => {
    setOpen(false);
    setSearch("");
    fn();
  };

  return (
    <>
      <Dialog.Root open={open} onOpenChange={(o) => (setOpen(o), o || setSearch(""))}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <Dialog.Content className="fixed left-1/2 top-[14vh] z-50 w-[94vw] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-surface shadow-lg animate-pop" aria-describedby={undefined}>
            <Dialog.Title className="sr-only">Paleta de comandos</Dialog.Title>
            <Command shouldFilter label="Paleta de comandos" loop>
              <div className="flex items-center gap-3 border-b border-border px-4">
                <Search className="size-4 shrink-0 text-fg-subtle" />
                <Command.Input value={search} onValueChange={setSearch} placeholder="Buscar leads, vistas y acciones" className="h-12 w-full bg-transparent text-[15px] outline-none placeholder:text-fg-subtle focus-visible:outline-none" />
                <Kbd>Esc</Kbd>
              </div>
              <Command.List className="max-h-[60vh] overflow-y-auto py-2 scrollbar-thin">
                <Command.Empty className="px-4 py-8 text-center text-[14px] text-fg-muted">{leads.isFetching ? "Buscando…" : "Sin resultados"}</Command.Empty>

                {q.length >= 2 && (leads.data?.rows.length ?? 0) > 0 && (
                  <Group heading={`Leads · ${leads.data!.total.toLocaleString("es-ES")} coincidencias`}>
                    {leads.data!.rows.map((l) => (
                      <Item
                        key={l.id}
                        value={`lead-${l.id} ${search}`}
                        icon={<span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-3 font-mono text-[10px] text-fg-muted">{l.nombre.slice(0, 2).toUpperCase()}</span>}
                        hint={<ScoreBadge score={l.score} />}
                        onSelect={() => run(() => router.push(`/leads?lead=${l.id}`))}
                      >
                        {l.nombre}
                        <span className="ml-2 text-[12px] text-fg-subtle">
                          {l.categoria_label} · {[l.ciudad, l.provincia].filter(Boolean).join(", ")}
                        </span>
                      </Item>
                    ))}
                    {leads.data!.total > 8 && (
                      <Item value={`ver-todos ${search}`} icon={<ArrowRight />} onSelect={() => run(() => router.push(`/leads?q=${encodeURIComponent(q)}`))}>
                        Ver los {leads.data!.total.toLocaleString("es-ES")} resultados en Leads
                      </Item>
                    )}
                  </Group>
                )}

                <Group heading="Ir a">
                  <Item value="ir dashboard" icon={<LayoutDashboard />} hint={<Kbd>G D</Kbd>} onSelect={() => run(() => router.push("/"))}>Dashboard</Item>
                  <Item value="ir leads explorador" icon={<Users />} hint={<Kbd>G L</Kbd>} onSelect={() => run(() => router.push("/leads"))}>Leads</Item>
                  <Item value="ir seguimiento kanban tablero" icon={<KanbanSquare />} hint={<Kbd>G S</Kbd>} onSelect={() => run(() => router.push("/seguimiento"))}>Seguimiento</Item>
                  <Item value="ir hoy bandeja vencidos" icon={<Inbox />} hint={<Kbd>G H</Kbd>} onSelect={() => run(() => router.push("/seguimiento?view=hoy"))}>Seguimientos de hoy</Item>
                  <Item value="ir calendario seguimientos" icon={<CalendarDays />} onSelect={() => run(() => router.push("/seguimiento?view=calendario"))}>Calendario de seguimientos</Item>
                  <Item value="ir mapa" icon={<Map />} hint={<Kbd>G M</Kbd>} onSelect={() => run(() => router.push("/mapa"))}>Mapa</Item>
                  {me.role === "admin" && <Item value="ir importar excel csv" icon={<Upload />} hint={<Kbd>G I</Kbd>} onSelect={() => run(() => router.push("/importar"))}>Importar</Item>}
                  <Item value="ir ajustes score pesos" icon={<Settings />} hint={<Kbd>G A</Kbd>} onSelect={() => run(() => router.push("/ajustes"))}>Ajustes</Item>
                </Group>

                <Group heading="Filtros rápidos">
                  {QUICK_FILTERS.filter((f) => !f.only || f.only === pais).map((f) => (
                    <Item key={f.label} value={`filtro ${f.label}`} icon={<f.icon />} onSelect={() => run(() => router.push(leadsHref(f.filter)))}>
                      {f.label}
                    </Item>
                  ))}
                </Group>

                <Group heading="Acciones">
                  {/* Países con leads; el resto solo aparece al buscar */}
                  {COUNTRIES.filter((c) => c !== pais && (search.trim() || c === "CA" || usedCountries?.some((u) => u.pais === c))).map((c) => (
                    <Item key={c} value={`pais cambiar a ${COUNTRY_META[c].name}`} icon={<Globe2 />} onSelect={() => run(() => setPais(c))}>
                      Cambiar a {COUNTRY_META[c].name}
                      <span className="ml-2 text-[12px] text-fg-subtle">ahora: {meta.name}</span>
                    </Item>
                  ))}
                  <Item value="tema claro oscuro" icon={<MoonStar />} hint={<Kbd>T</Kbd>} onSelect={() => run(toggleTheme)}>Cambiar tema</Item>
                  <Item value="atajos teclado ayuda" icon={<Keyboard />} hint={<Kbd>?</Kbd>} onSelect={() => run(() => setHelp(true))}>Atajos de teclado</Item>
                  <Item
                    value="cerrar sesion salir logout"
                    icon={<LogOut />}
                    onSelect={() =>
                      run(async () => {
                        await fetch("/api/auth/logout", { method: "POST" });
                        window.location.href = "/login";
                      })
                    }
                  >
                    Cerrar sesión
                  </Item>
                </Group>
              </Command.List>
            </Command>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={help} onOpenChange={setHelp}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[94vw] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-surface p-6 shadow-lg animate-pop scrollbar-thin">
            <Dialog.Title className="text-[16px] font-medium">Atajos de teclado</Dialog.Title>
            <Dialog.Description className="mt-1 text-[14px] text-fg-muted">Funcionan siempre que no estés escribiendo en un campo</Dialog.Description>
            <div className="mt-5 grid gap-6 sm:grid-cols-2">
              {SHORTCUTS.map((g) => (
                <section key={g.group}>
                  <h3 className="mb-2 text-[13px] text-fg-subtle">{g.group}</h3>
                  <dl className="space-y-2">
                    {g.items.map((it) => (
                      <div key={it.label} className="flex items-center justify-between gap-3 text-[14px]">
                        <dt className="text-fg">{it.label}</dt>
                        <dd className="flex shrink-0 gap-1">
                          {it.keys.map((k) => (
                            <Kbd key={k}>{k}</Kbd>
                          ))}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
