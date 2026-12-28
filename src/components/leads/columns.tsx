"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { motion } from "framer-motion";
import { Ban, Copy, Facebook, Globe, Instagram, Mail, Phone } from "lucide-react";
import { Avatar, Badge, Checkbox, Tooltip } from "@/components/ui/primitives";
import type { SortableColumn } from "@/lib/leads/filters";
import { formatPhone } from "@/lib/parsers/phone";
import { motionEnter } from "@/lib/motion";
import { cn, initials, relativeTime } from "@/lib/utils";
import { Highlight, LeadTypeBadge, ScoreBadge, StagePill } from "./cells";
import { CITY_SOURCE_LABEL, IDIOMA_LABEL, problemFull, problemShort } from "./labels";
import type { Facets, LeadListRow } from "./use-leads";

export interface TableMeta {
  terms: string[];
  facets: Facets | undefined;
  isSelected: (id: number) => boolean;
  toggleSelected: (id: number, shift: boolean) => void;
  allState: boolean | "indeterminate";
  toggleAll: () => void;
}

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> {
    label: string;
    sortId?: SortableColumn;
    align?: "right" | "center";
  }
}

const meta = (t: unknown) => t as TableMeta;

function ContactIcon({ on, icon: Icon, label, href }: { on: boolean; icon: typeof Mail; label: string; href?: string | null }) {
  const cls = cn("flex size-6 items-center justify-center rounded-md transition-colors", on ? "text-fg-muted hover:bg-surface-3 hover:text-fg" : "text-fg-subtle/40");
  if (!on || !href) return <span className={cls} aria-label={on ? label : `Sin ${label.toLowerCase()}`}><Icon className="size-3.5" /></span>;
  return (
    <Tooltip content={label}>
      <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" onClick={(e) => e.stopPropagation()} className={cls} aria-label={label}>
        <Icon className="size-3.5" />
      </a>
    </Tooltip>
  );
}

export const COLUMNS: ColumnDef<LeadListRow>[] = [
  {
    id: "select",
    size: 40,
    minSize: 40,
    maxSize: 40,
    enableResizing: false,
    enableHiding: false,
    meta: { label: "Selección" },
    header: ({ table }) => {
      const m = meta(table.options.meta);
      return <Checkbox checked={m.allState} onCheckedChange={m.toggleAll} aria-label="Seleccionar todos" onClick={(e) => e.stopPropagation()} />;
    },
    cell: ({ row, table }) => {
      const m = meta(table.options.meta);
      return (
        <Checkbox
          checked={m.isSelected(row.original.id)}
          onClick={(e) => {
            e.stopPropagation();
            m.toggleSelected(row.original.id, e.shiftKey);
          }}
          aria-label={`Seleccionar ${row.original.nombre}`}
        />
      );
    },
  },
  {
    id: "nombre",
    size: 280,
    minSize: 160,
    enableHiding: false,
    meta: { label: "Nombre", sortId: "nombre" },
    header: "Nombre",
    cell: ({ row, table }) => {
      const r = row.original;
      return (
        <div className="flex min-w-0 items-center gap-2">
          <motion.span
            layoutId={`lead-avatar-${r.id}`}
            transition={motionEnter}
            className="flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-3 font-mono text-[10px] text-fg-muted"
            aria-hidden
          >
            {initials(r.nombre)}
          </motion.span>
          <Highlight text={r.nombre} terms={meta(table.options.meta).terms} className="truncate text-fg" />
          {r.do_not_contact && (
            <Tooltip content="Marcado como no contactar">
              <Ban className="size-3.5 shrink-0 text-danger" aria-label="No contactar" />
            </Tooltip>
          )}
          {r.duplicate_group_id != null && r.duplicate_status === "pendiente" && (
            <Tooltip content="Duplicado probable — revisar">
              <Copy className="size-3.5 shrink-0 text-warning" aria-label="Duplicado probable" />
            </Tooltip>
          )}
        </div>
      );
    },
  },
  {
    id: "score",
    size: 100,
    minSize: 84,
    meta: { label: "Score", sortId: "score" },
    header: "Score",
    cell: ({ row }) => <ScoreBadge score={row.original.score} />,
  },
  {
    id: "tipo_lead",
    size: 136,
    meta: { label: "Tipo", sortId: "tipo_lead" },
    header: "Tipo",
    cell: ({ row }) => <LeadTypeBadge type={row.original.tipo_lead} short />,
  },
  {
    id: "categoria",
    size: 190,
    meta: { label: "Categoría", sortId: "categoria_label" },
    header: "Categoría",
    cell: ({ row }) => (
      <div className="min-w-0 truncate">
        <span className="text-fg">{row.original.categoria_label}</span>
        <span className="ml-1.5 text-[11px] text-fg-subtle">{row.original.macro_categoria}</span>
      </div>
    ),
  },
  {
    id: "ubicacion",
    size: 170,
    meta: { label: "Ubicación", sortId: "ciudad" },
    header: "Ubicación",
    cell: ({ row, table }) => {
      const r = row.original;
      const inferred = r.ciudad_origen === "postal" || r.ciudad_origen === "geo";
      return (
        <div className="flex min-w-0 items-center gap-1.5">
          {r.ciudad ? (
            <span title={inferred ? CITY_SOURCE_LABEL[r.ciudad_origen!] : undefined} className={cn("truncate", inferred && "decoration-fg-subtle/60 underline decoration-dotted underline-offset-2")}>
              <Highlight text={r.ciudad} terms={meta(table.options.meta).terms} />
            </span>
          ) : (
            <span className="text-fg-subtle">—</span>
          )}
          <span className="max-w-24 shrink-0 truncate font-mono text-[12px] text-fg-subtle" title={r.region}>{r.provincia}</span>
        </div>
      );
    },
  },
  {
    id: "contacto",
    size: 150,
    enableSorting: false,
    meta: { label: "Canales" },
    header: "Canales",
    cell: ({ row }) => {
      const r = row.original;
      return (
        <div className="flex items-center gap-0.5">
          <ContactIcon on={!!r.email} icon={Mail} label="Email" href={r.email && !r.do_not_contact ? `mailto:${r.email}` : null} />
          <ContactIcon on={!!r.telefono_e164} icon={Phone} label="Teléfono" href={r.telefono_e164 && !r.do_not_contact ? `tel:${r.telefono_e164}` : null} />
          <ContactIcon on={!!r.web} icon={Globe} label="Web" href={r.web} />
          <ContactIcon on={!!r.facebook_url} icon={Facebook} label="Facebook" href={r.facebook_url} />
          <ContactIcon on={!!r.instagram_url} icon={Instagram} label="Instagram" href={r.instagram_url} />
        </div>
      );
    },
  },
  {
    id: "email",
    size: 220,
    enableSorting: false,
    meta: { label: "Email" },
    header: "Email",
    cell: ({ row, table }) => <Highlight text={row.original.email} terms={meta(table.options.meta).terms} className="truncate text-fg-muted" />,
  },
  {
    id: "telefono",
    size: 150,
    enableSorting: false,
    meta: { label: "Teléfono" },
    header: "Teléfono",
    cell: ({ row }) => <span className="tabular truncate text-fg-muted">{formatPhone(row.original.telefono_e164) || "—"}</span>,
  },
  {
    id: "n_legales",
    size: 92,
    meta: { label: "Legales", sortId: "n_legales", align: "right" },
    header: "Legales",
    cell: ({ row }) => {
      const n = row.original.n_legales;
      return n ? <span className="tabular font-mono text-fg">{n}</span> : <span className="text-fg-subtle">—</span>;
    },
  },
  {
    id: "problemas",
    size: 240,
    enableSorting: false,
    meta: { label: "Problemas" },
    header: "Problemas",
    cell: ({ row }) => {
      const p = row.original.problemas;
      if (!p.length) return <span className="text-fg-subtle">—</span>;
      return (
        <div className="flex min-w-0 items-center gap-1 overflow-hidden" title={p.map(problemFull).join(" · ")}>
          {p.slice(0, 2).map((t) => (
            <Badge key={t}>{problemShort(t)}</Badge>
          ))}
          {p.length > 2 && <span className="text-[11px] text-fg-subtle">+{p.length - 2}</span>}
        </div>
      );
    },
  },
  {
    id: "rastreadores",
    size: 200,
    enableSorting: false,
    meta: { label: "Rastreadores" },
    header: "Rastreadores",
    cell: ({ row }) => {
      const r = row.original;
      if (!r.rastreadores.length) return <span className="text-fg-subtle">—</span>;
      return (
        <div className="flex min-w-0 items-center gap-1 overflow-hidden" title={r.rastreadores.join(", ")}>
          {r.rastreadores.slice(0, 2).map((t) => (
            <Badge key={t} className={cn(r.rastreadores_sin_aviso.includes(t) && "text-fg")} title={r.rastreadores_sin_aviso.includes(t) ? "Sin aviso de cookies" : undefined}>
              {t.replace("Google Analytics/Tag Manager", "Google Analytics")}
            </Badge>
          ))}
          {r.rastreadores.length > 2 && <span className="text-[11px] text-fg-subtle">+{r.rastreadores.length - 2}</span>}
        </div>
      );
    },
  },
  {
    id: "tiempo_carga",
    size: 92,
    meta: { label: "Carga", sortId: "tiempo_carga", align: "right" },
    header: "Carga",
    cell: ({ row }) => {
      const t = row.original.tiempo_carga;
      if (t == null) return <span className="text-fg-subtle">—</span>;
      return <span className={cn("tabular font-mono text-[12px]", t >= 8 ? "text-warning" : "text-fg-muted")}>{t.toFixed(1)} s</span>;
    },
  },
  {
    id: "idioma_web",
    size: 84,
    enableSorting: false,
    meta: { label: "Idioma" },
    header: "Idioma",
    cell: ({ row }) => <span className="text-fg-muted">{row.original.idioma_web ? (IDIOMA_LABEL[row.original.idioma_web] ?? row.original.idioma_web) : "—"}</span>,
  },
  {
    id: "etapa",
    size: 160,
    meta: { label: "Estado", sortId: "stage" },
    header: "Estado",
    cell: ({ row, table }) => {
      const s = meta(table.options.meta).facets?.stage_id.find((x) => Number(x.value) === row.original.stage_id);
      return s ? <StagePill name={s.label} color={s.color ?? "#888"} /> : <span className="text-[12px] text-fg-subtle">Sin contactar</span>;
    },
  },
  {
    id: "vendedor",
    size: 160,
    meta: { label: "Vendedor", sortId: "assigned" },
    header: "Vendedor",
    cell: ({ row, table }) => {
      const u = meta(table.options.meta).facets?.assigned_to.find((x) => Number(x.value) === row.original.assigned_to);
      return u ? (
        <span className="flex min-w-0 items-center gap-1.5">
          <Avatar name={u.label} color={u.color} size={20} />
          <span className="truncate">{u.label}</span>
        </span>
      ) : (
        <span className="text-fg-subtle">—</span>
      );
    },
  },
  {
    id: "ultimo_contacto",
    size: 130,
    meta: { label: "Último contacto", sortId: "last_contact_at" },
    header: "Último contacto",
    cell: ({ row }) => <span className="text-fg-muted">{relativeTime(row.original.last_contact_at)}</span>,
  },
  {
    id: "etiquetas",
    size: 170,
    enableSorting: false,
    meta: { label: "Etiquetas" },
    header: "Etiquetas",
    cell: ({ row, table }) => {
      const tags = meta(table.options.meta).facets?.tags.filter((t) => row.original.tag_ids.includes(Number(t.value))) ?? [];
      if (!tags.length) return <span className="text-fg-subtle">—</span>;
      return (
        <div className="flex min-w-0 gap-1 overflow-hidden">
          {tags.slice(0, 2).map((t) => (
            <Badge key={t.value} color={t.color}>
              {t.label}
            </Badge>
          ))}
          {tags.length > 2 && <span className="text-[11px] text-fg-subtle">+{tags.length - 2}</span>}
        </div>
      );
    },
  },
];

export const DEFAULT_COLUMN_ORDER = COLUMNS.map((c) => c.id!);
export const DEFAULT_VISIBILITY: Record<string, boolean> = { email: false, telefono: false, idioma_web: false, rastreadores: false, etiquetas: false };
export const DEFAULT_PINNING = { left: ["select", "nombre"], right: [] as string[] };
