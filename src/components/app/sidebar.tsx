"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronsLeft, Keyboard, KanbanSquare, LayoutDashboard, LogOut, Map, Menu, Search, Settings, Upload, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Avatar, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, Kbd, Tooltip } from "@/components/ui/primitives";
import { CommandCenter, OPEN_PALETTE_EVENT, OPEN_SHORTCUTS_EVENT } from "./command-center";
import { CountrySwitcher } from "./country-context";
import { useBoardSummary } from "@/components/board/use-board";
import { useHydrated } from "./client-only";
import { useT } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/messages";
import { motionEnter, motionMenu } from "@/lib/motion";
import { api, cn } from "@/lib/utils";
import { Logo } from "./logo";
import { useSession } from "./session-context";
import { ThemeToggle } from "./theme-toggle";

const NAV: { href: string; key: MessageKey; icon: typeof Users; shortcut: string; adminOnly?: boolean }[] = [
  { href: "/", key: "nav.dashboard", icon: LayoutDashboard, shortcut: "G D" },
  { href: "/leads", key: "nav.leads", icon: Users, shortcut: "G L" },
  { href: "/seguimiento", key: "nav.seguimiento", icon: KanbanSquare, shortcut: "G S" },
  { href: "/mapa", key: "nav.mapa", icon: Map, shortcut: "G M" },
  { href: "/importar", key: "nav.importar", icon: Upload, shortcut: "G I", adminOnly: true },
  { href: "/ajustes", key: "nav.ajustes", icon: Settings, shortcut: "G A" },
];

const STORAGE_KEY = "am:sidebar-collapsed";

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === "1");
    } catch {}
  }, []);
  useEffect(() => setMobileOpen(false), [pathname]);

  // Precarga en segundo plano lo que necesita el explorador de Leads (opciones de los filtros),
  // para que al abrirlo no haya que esperarlo. Usa la misma clave y vida que useFacets().
  const qc = useQueryClient();
  useEffect(() => {
    const run = () => qc.prefetchQuery({ queryKey: ["facets"], queryFn: () => api("/api/leads/facets"), staleTime: 5 * 60_000 });
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(run);
      return () => w.cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(run, 1500);
    return () => window.clearTimeout(t);
  }, [qc]);

  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(STORAGE_KEY, c ? "0" : "1");
      } catch {}
      return !c;
    });

  // Atajo "[" para contraer/expandir
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "[" && !isTyping(e)) toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-dvh overflow-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-accent-fg">
        Saltar al contenido
      </a>
      {/* Escritorio / tablet */}
      <aside className={cn("hidden shrink-0 border-r border-border bg-sidebar md:flex", collapsed ? "w-14" : "w-60")}>
        <SidebarContent collapsed={collapsed} onToggle={toggle} />
      </aside>

      {/* Móvil */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-black/40 md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={motionMenu} onClick={() => setMobileOpen(false)} />
            <motion.aside
              className="fixed inset-y-0 left-0 z-50 flex w-64 border-r border-border bg-sidebar shadow-lg md:hidden"
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={motionEnter}
            >
              <SidebarContent collapsed={false} onToggle={() => setMobileOpen(false)} mobile />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 items-center gap-2 border-b border-border bg-surface px-3 md:hidden">
          <Button variant="ghost" size="icon-sm" onClick={() => setMobileOpen(true)} aria-label="Abrir menú">
            <Menu />
          </Button>
          <Logo size={22} />
          <span className="text-[15px] font-medium">Automind</span>
          <span className="ml-auto"><CountrySwitcher collapsed /></span>
        </div>
        <main id="main" className="min-h-0 flex-1 overflow-hidden">
          {children}
        </main>
      </div>
      <CommandCenter />
    </div>
  );
}

function SidebarContent({ collapsed, onToggle, mobile }: { collapsed: boolean; onToggle: () => void; mobile?: boolean }) {
  const t = useT();
  const pathname = usePathname();
  const user = useSession();
  const { data: summary } = useBoardSummary();
  const hydrated = useHydrated();
  const overdue = hydrated ? (summary?.overdue ?? 0) : 0;

  return (
    <nav aria-label="Principal" className="flex w-full flex-col">
      <div className={cn("flex h-14 items-center gap-2.5 px-4", collapsed && "justify-center px-0")}>
        <Logo size={22} />
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-medium leading-tight">Automind</div>
          </div>
        )}
        {!collapsed && (
          <Tooltip content={mobile ? t("common.close") : t("nav.collapse")} shortcut={mobile ? undefined : "["}>
            <Button variant="ghost" size="icon-xs" onClick={onToggle} aria-label={mobile ? t("common.close") : t("nav.collapse")}>
              {mobile ? <X /> : <ChevronsLeft />}
            </Button>
          </Tooltip>
        )}
      </div>

      <div className={cn("px-2 pb-2", collapsed && "flex justify-center")}>
        <CountrySwitcher collapsed={collapsed} />
      </div>

      <div className={cn("px-2 pb-1", collapsed && "flex justify-center")}>
        <button
          onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
          aria-label="Buscar y comandos (Ctrl K)"
          className={cn("flex h-8 w-full items-center gap-2.5 rounded-lg border border-border bg-surface px-2.5 text-[13px] text-fg-subtle shadow-sm transition-colors hover:border-border-strong hover:text-fg-muted", collapsed && "w-8 justify-center px-0")}
        >
          <Search className="size-4 shrink-0" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">Buscar</span>
              <Kbd>Ctrl K</Kbd>
            </>
          )}
        </button>
      </div>

      <ul className="flex flex-1 flex-col gap-0.5 px-2 pt-2">
        {NAV.filter((n) => !n.adminOnly || user.role === "admin").map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const Icon = item.icon;
          const link = (
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[14px] text-fg-muted transition-colors hover:bg-surface-3/60 hover:text-fg",
                active && "text-fg",
                collapsed && "justify-center px-0",
              )}
            >
              {active && (
                <motion.span layoutId={mobile ? "nav-active-m" : "nav-active"} className="absolute inset-0 rounded-lg border border-border bg-surface shadow-sm" transition={motionMenu} />
              )}
              <Icon className={cn("relative size-4 shrink-0 transition-colors", active ? "text-fg" : "text-fg-subtle group-hover:text-fg-muted")} />
              {!collapsed && <span className="relative truncate">{t(item.key)}</span>}
              {item.href === "/seguimiento" && overdue > 0 &&
                (collapsed ? (
                  <span aria-hidden className="absolute right-2 top-1.5 size-1.5 rounded-full bg-danger" />
                ) : (
                  <span className="relative ml-auto font-mono text-[12px] text-danger" title={`${overdue} seguimientos vencidos`}>
                    {overdue}
                    <span className="sr-only"> seguimientos vencidos</span>
                  </span>
                ))}
            </Link>
          );
          return <li key={item.href}>{collapsed ? <Tooltip content={t(item.key)} side="right" shortcut={item.shortcut}>{link}</Tooltip> : link}</li>;
        })}
      </ul>

      <div className={cn("flex items-center gap-1 border-t border-border p-2", collapsed && "flex-col")}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className={cn("flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1.5 text-left transition-colors hover:bg-surface-2", collapsed && "flex-none")} aria-label="Menú de usuario">
              <Avatar name={user.name} color={user.avatarColor} size={26} />
              {!collapsed && (
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium leading-tight">{user.name}</span>
                  <span className="block truncate text-[11px] text-fg-subtle">{t(`roles.${user.role}`)}</span>
                </span>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-56">
            <DropdownMenuLabel>{user.email}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => window.dispatchEvent(new Event(OPEN_SHORTCUTS_EVENT))}>
              <Keyboard /> Atajos de teclado
              <Kbd className="ml-auto">?</Kbd>
            </DropdownMenuItem>
            <DropdownMenuItem
              danger
              onSelect={async () => {
                await fetch("/api/auth/logout", { method: "POST" });
                window.location.href = "/login";
              }}
            >
              <LogOut /> {t("nav.logout")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <ThemeToggle />
        {collapsed && (
          <Tooltip content={t("nav.expand")} side="right" shortcut="[">
            <Button variant="ghost" size="icon-sm" onClick={onToggle} aria-label={t("nav.expand")}>
              <ChevronsLeft className="rotate-180" />
            </Button>
          </Tooltip>
        )}
      </div>
    </nav>
  );
}

export function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}
