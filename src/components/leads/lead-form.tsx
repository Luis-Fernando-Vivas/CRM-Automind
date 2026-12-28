"use client";

import { type ReactNode, useId, useMemo } from "react";
import { useCountry } from "@/components/app/country-context";
import { Input } from "@/components/ui/primitives";
import { COUNTRIES, COUNTRY_META, hasRegionCatalog, type Pais } from "@/lib/country";
import { LEAD_TYPES } from "@/lib/scoring";
import { cn } from "@/lib/utils";
import { CO_DEPARTMENTS, NO_REGION, PROVINCES } from "@/server/import/mapping";
import { LEAD_TYPE_META } from "./labels";
import { useFacets } from "./use-leads";

/** Datos del negocio: comunes al alta manual y a la edición. */
export interface LeadFields {
  pais: Pais;
  nombre: string;
  provincia: string;
  ciudad: string;
  direccion: string;
  postal: string;
  categoria: string;
  tipo_lead: string;
  web: string;
  email: string;
  telefono: string;
  facebook: string;
  instagram: string;
}

export const EMPTY_FIELDS: Omit<LeadFields, "pais"> = {
  nombre: "", provincia: "", ciudad: "", direccion: "", postal: "", categoria: "", tipo_lead: "", web: "", email: "",
  telefono: "", facebook: "", instagram: "",
};

/** La región solo es obligatoria en los países con catálogo. */
export const isLeadFormValid = (f: LeadFields) => !!f.nombre.trim() && (!!f.provincia || !hasRegionCatalog(f.pais));

const selectCls =
  "h-8 w-full rounded-lg border border-border bg-surface px-2 text-[13px] text-fg shadow-sm outline-none transition-colors hover:border-border-strong focus:border-accent focus:ring-2 focus:ring-accent/20";

const PHONE_EXAMPLE: Partial<Record<Pais, string>> = { CA: "416 555 0123", CO: "300 123 4567" };

export function FormField({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1", className)}>
      <span className="text-[12px] text-fg-muted">{label}</span>
      {children}
    </label>
  );
}

export function LeadFormFields({
  value: f,
  onChange,
  currentCategory,
}: {
  value: LeadFields;
  onChange: (patch: Partial<LeadFields>) => void;
  /** Categoría actual del lead, por si es poco frecuente y no está entre las opciones. */
  currentCategory?: { value: string; label: string };
}) {
  const uid = useId();
  const { pais: activePais } = useCountry();
  const { data: facets } = useFacets();
  const meta = COUNTRY_META[f.pais];
  // Las sugerencias son del país activo
  const local = f.pais === activePais ? facets : undefined;

  const regions = useMemo(() => {
    if (!hasRegionCatalog(f.pais)) return null;
    return Object.entries(f.pais === "CO" ? CO_DEPARTMENTS : PROVINCES)
      // "Sin departamento" solo se ofrece si es el valor que ya tiene el lead
      .filter(([code]) => code !== NO_REGION || f.provincia === NO_REGION)
      .sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [f.pais, f.provincia]);

  const categories = useMemo(() => {
    const list = (facets?.categoria_valor ?? []).map((c) => ({ value: c.value, label: c.label }));
    if (currentCategory && !list.some((c) => c.value === currentCategory.value)) list.push(currentCategory);
    return list.sort((a, b) => a.label.localeCompare(b.label, "es"));
  }, [facets, currentCategory]);

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <FormField label="Nombre del negocio *" className="sm:col-span-2">
        <Input autoFocus required value={f.nombre} onChange={(e) => onChange({ nombre: e.target.value })} placeholder="Ej. Clínica Dental Norte" />
      </FormField>
      <FormField label="País *">
        <select className={selectCls} value={f.pais} onChange={(e) => onChange({ pais: e.target.value as Pais, provincia: "" })}>
          {COUNTRIES.map((c) => (
            <option key={c} value={c}>{COUNTRY_META[c].name}</option>
          ))}
        </select>
      </FormField>
      <FormField label={regions ? `${meta.region} *` : meta.region}>
        {regions ? (
          <select required className={selectCls} value={f.provincia} onChange={(e) => onChange({ provincia: e.target.value })}>
            <option value="">Elegir…</option>
            {regions.map(([code, name]) => (
              <option key={code} value={code}>{name}</option>
            ))}
          </select>
        ) : (
          <>
            <Input value={f.provincia} maxLength={80} onChange={(e) => onChange({ provincia: e.target.value })} list={`${uid}-regions`} />
            <datalist id={`${uid}-regions`}>
              {(local?.provincia ?? []).filter((p) => p.value !== NO_REGION).map((p) => (
                <option key={p.value} value={p.value} />
              ))}
            </datalist>
          </>
        )}
      </FormField>
      <FormField label="Ciudad">
        <Input value={f.ciudad} onChange={(e) => onChange({ ciudad: e.target.value })} list={`${uid}-cities`} />
        <datalist id={`${uid}-cities`}>
          {(local?.ciudad ?? []).filter((c) => !f.provincia || c.provincia === f.provincia).slice(0, 300).map((c) => (
            <option key={c.value} value={c.value} />
          ))}
        </datalist>
      </FormField>
      <FormField label="Código postal">
        <Input value={f.postal} maxLength={20} onChange={(e) => onChange({ postal: e.target.value })} />
      </FormField>
      <FormField label="Dirección" className="sm:col-span-2">
        <Input value={f.direccion} onChange={(e) => onChange({ direccion: e.target.value })} />
      </FormField>
      <FormField label="Categoría">
        <select className={selectCls} value={f.categoria} onChange={(e) => onChange({ categoria: e.target.value })}>
          <option value="">Sin categoría</option>
          {categories.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
      </FormField>
      <FormField label="Tipo de lead">
        <select className={selectCls} value={f.tipo_lead} onChange={(e) => onChange({ tipo_lead: e.target.value })}>
          <option value="">Automático (según web y redes)</option>
          {LEAD_TYPES.map((t) => (
            <option key={t} value={t}>{LEAD_TYPE_META[t]?.label ?? t}</option>
          ))}
        </select>
      </FormField>
      <FormField label="Email">
        <Input type="email" value={f.email} onChange={(e) => onChange({ email: e.target.value })} />
      </FormField>
      <FormField label="Teléfono">
        <Input type="tel" value={f.telefono} onChange={(e) => onChange({ telefono: e.target.value })} placeholder={PHONE_EXAMPLE[f.pais] ?? "Con o sin prefijo"} />
      </FormField>
      <FormField label="Web" className="sm:col-span-2">
        <Input value={f.web} onChange={(e) => onChange({ web: e.target.value })} placeholder="ejemplo.com" />
      </FormField>
      <FormField label="Facebook">
        <Input value={f.facebook} onChange={(e) => onChange({ facebook: e.target.value })} placeholder="facebook.com/…" />
      </FormField>
      <FormField label="Instagram">
        <Input value={f.instagram} onChange={(e) => onChange({ instagram: e.target.value })} placeholder="@usuario" />
      </FormField>
    </div>
  );
}
