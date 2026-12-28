/** Utilidades de fechas de seguimiento (en la zona horaria del navegador). */
import { useMemo } from "react";
import { useCountry } from "@/components/app/country-context";
import { ALL, type Amounts, formatAmounts, formatMoney, type Pais } from "@/lib/country";

export function startOfDay(d = new Date()): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export type DueState = "overdue" | "today" | "soon" | "later" | "none";

export function dueState(iso: string | null | undefined): DueState {
  if (!iso) return "none";
  const d = new Date(iso);
  const today = startOfDay();
  if (d < today) return "overdue";
  if (d < addDays(today, 1)) return "today";
  if (d < addDays(today, 7)) return "soon";
  return "later";
}

const dayFmt = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" });
const weekdayFmt = new Intl.DateTimeFormat("es-ES", { weekday: "long" });

export function formatDue(iso: string | null | undefined): string {
  if (!iso) return "Sin fecha";
  const d = new Date(iso);
  const today = startOfDay();
  const diff = Math.round((startOfDay(d).getTime() - today.getTime()) / 86_400_000);
  if (diff === 0) return "Hoy";
  if (diff === 1) return "Mañana";
  if (diff === -1) return "Ayer";
  if (diff < 0) return `Hace ${-diff} días`;
  if (diff < 7) return weekdayFmt.format(d).replace(/^./, (c) => c.toUpperCase());
  return dayFmt.format(d);
}

export function daysSinceContact(iso: string | null | undefined): number | null {
  if (!iso) return null;
  return Math.floor((startOfDay().getTime() - startOfDay(new Date(iso)).getTime()) / 86_400_000);
}

/** Fecha ISO a las 9:00 locales de dentro de `n` días. */
export function followUpIn(n: number): string {
  const d = addDays(startOfDay(), n);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}

/** Importes en la moneda de cada lead; los totales de "Todos" van separados por moneda. */
export function useMoneyFormat() {
  const { pais: scope } = useCountry();
  return useMemo(
    () => ({
      one: (n: number, pais: Pais) => formatMoney(n, pais, scope === ALL),
      total: (amounts: Amounts) => formatAmounts(amounts, scope),
    }),
    [scope],
  );
}

export const CHANNELS: { value: string; label: string }[] = [
  { value: "email", label: "Email" },
  { value: "llamada", label: "Llamada" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "facebook", label: "Facebook" },
  { value: "instagram", label: "Instagram" },
  { value: "visita", label: "Visita" },
  { value: "otro", label: "Otro" },
];

export const PRIORITIES = [
  { value: "baja", label: "Baja", color: "var(--fg-subtle)" },
  { value: "media", label: "Media", color: "var(--fg-muted)" },
  { value: "alta", label: "Alta", color: "var(--warning)" },
  { value: "urgente", label: "Urgente", color: "var(--danger)" },
] as const;
