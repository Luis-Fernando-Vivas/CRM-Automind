"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "radix-ui";
import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useCountry } from "@/components/app/country-context";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Textarea } from "@/components/ui/primitives";
import { COUNTRY_META } from "@/lib/country";
import { LEAD_TYPES } from "@/lib/scoring";
import { cn } from "@/lib/utils";
import { CO_DEPARTMENTS, PROVINCES } from "@/server/import/mapping";
import type { CreateLeadResult, DuplicateCandidate } from "@/server/leads/create";
import { LEAD_TYPE_META } from "./labels";
import { useFacets } from "./use-leads";

interface FormState {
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
  nota: string;
  assign_to_me: boolean;
  send_to_board: boolean;
}

const EMPTY: FormState = {
  nombre: "", provincia: "", ciudad: "", direccion: "", postal: "", categoria: "", tipo_lead: "", web: "", email: "",
  telefono: "", facebook: "", instagram: "", nota: "", assign_to_me: true, send_to_board: false,
};

const REASON_LABEL: Record<DuplicateCandidate["reason"], string> = { email: "mismo email", telefono: "mismo teléfono", nombre: "mismo nombre" };

const selectCls =
  "h-8 w-full rounded-lg border border-border bg-surface px-2 text-[13px] text-fg shadow-sm outline-none transition-colors hover:border-border-strong focus:border-accent focus:ring-2 focus:ring-accent/20";

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1", className)}>
      <span className="text-[12px] text-fg-muted">{label}</span>
      {children}
    </label>
  );
}

/** Alta manual de un lead en el país activo. Al crear, abre su ficha. */
export function NewLeadDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (id: number) => void }) {
  const { pais } = useCountry();
  const meta = COUNTRY_META[pais];
  const { data: facets } = useFacets();
  const qc = useQueryClient();
  const [f, setF] = useState<FormState>(EMPTY);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[] | null>(null);

  useEffect(() => {
    if (open) {
      setF(EMPTY);
      setDuplicates(null);
    }
  }, [open]);
  // Cambiar cualquier dato invalida el aviso de duplicados
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setF((s) => ({ ...s, [k]: v }));
    setDuplicates(null);
  };

  const regions = useMemo(() => {
    const src = pais === "CO" ? CO_DEPARTMENTS : PROVINCES;
    return Object.entries(src)
      .filter(([code]) => code !== "NA")
      .sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [pais]);

  const categories = useMemo(
    () => [...(facets?.categoria_valor ?? [])].sort((a, b) => a.label.localeCompare(b.label, "es")),
    [facets],
  );

  const create = useMutation({
    mutationFn: (allowDuplicate: boolean) => {
      const { assign_to_me, send_to_board, tipo_lead, ...text } = f;
      const json: Record<string, unknown> = { assign_to_me, send_to_board, allow_duplicate: allowDuplicate };
      if (tipo_lead) json.tipo_lead = tipo_lead;
      for (const [k, v] of Object.entries(text)) if (v.trim()) json[k] = v.trim();
      return fetch("/api/leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(json) }).then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as CreateLeadResult & { error?: string };
        if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`);
        return body;
      });
    },
    onSuccess: (res) => {
      if (!res.created) {
        setDuplicates(res.duplicates);
        return;
      }
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["facets"] });
      qc.invalidateQueries({ queryKey: ["board"] });
      toast.success(`Lead «${f.nombre.trim()}» creado`, { description: res.warnings.length ? res.warnings.join(" · ") : undefined });
      onOpenChange(false);
      onCreated(res.id);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const canSubmit = f.nombre.trim() && f.provincia && !create.isPending;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (canSubmit) create.mutate(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[94vw] max-w-xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-border bg-surface shadow-lg animate-pop">
          <form onSubmit={submit} className="flex min-h-0 flex-col">
            <div className="px-6 pt-6">
              <Dialog.Title className="text-[16px] font-medium">Nuevo lead</Dialog.Title>
              <Dialog.Description className="mt-1 text-[14px] text-fg-muted">
                Se crea en {meta.name}. Teléfono, web y redes se normalizan igual que en una importación.
              </Dialog.Description>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Nombre del negocio *" className="sm:col-span-2">
                  <Input autoFocus required value={f.nombre} onChange={(e) => set("nombre", e.target.value)} placeholder="Ej. Clínica Dental Norte" />
                </Field>
                <Field label={`${meta.region} *`}>
                  <select required className={selectCls} value={f.provincia} onChange={(e) => set("provincia", e.target.value)}>
                    <option value="">Elegir…</option>
                    {regions.map(([code, name]) => (
                      <option key={code} value={code}>{name}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Ciudad">
                  <Input value={f.ciudad} onChange={(e) => set("ciudad", e.target.value)} list="new-lead-cities" />
                  <datalist id="new-lead-cities">
                    {(facets?.ciudad ?? []).filter((c) => !f.provincia || c.provincia === f.provincia).slice(0, 300).map((c) => (
                      <option key={c.value} value={c.value} />
                    ))}
                  </datalist>
                </Field>
                <Field label="Dirección">
                  <Input value={f.direccion} onChange={(e) => set("direccion", e.target.value)} />
                </Field>
                <Field label="Código postal">
                  <Input value={f.postal} onChange={(e) => set("postal", e.target.value)} />
                </Field>
                <Field label="Categoría">
                  <select className={selectCls} value={f.categoria} onChange={(e) => set("categoria", e.target.value)}>
                    <option value="">Sin categoría</option>
                    {categories.map((c) => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Tipo de lead">
                  <select className={selectCls} value={f.tipo_lead} onChange={(e) => set("tipo_lead", e.target.value)}>
                    <option value="">Automático (según web y redes)</option>
                    {LEAD_TYPES.map((t) => (
                      <option key={t} value={t}>{LEAD_TYPE_META[t]?.label ?? t}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Email">
                  <Input type="email" value={f.email} onChange={(e) => set("email", e.target.value)} />
                </Field>
                <Field label="Teléfono">
                  <Input type="tel" value={f.telefono} onChange={(e) => set("telefono", e.target.value)} placeholder={pais === "CO" ? "300 123 4567" : "416 555 0123"} />
                </Field>
                <Field label="Web" className="sm:col-span-2">
                  <Input value={f.web} onChange={(e) => set("web", e.target.value)} placeholder="ejemplo.com" />
                </Field>
                <Field label="Facebook">
                  <Input value={f.facebook} onChange={(e) => set("facebook", e.target.value)} placeholder="facebook.com/…" />
                </Field>
                <Field label="Instagram">
                  <Input value={f.instagram} onChange={(e) => set("instagram", e.target.value)} placeholder="@usuario" />
                </Field>
                <Field label="Nota inicial" className="sm:col-span-2">
                  <Textarea rows={3} value={f.nota} onChange={(e) => set("nota", e.target.value)} placeholder="Cómo llegó este lead, contexto…" />
                </Field>
              </div>

              <div className="mt-4 flex flex-col gap-2">
                <label className="flex items-center gap-2 text-[13px]">
                  <Checkbox checked={f.assign_to_me} onCheckedChange={(v) => set("assign_to_me", v === true)} />
                  Asignármelo
                </label>
                <label className="flex items-center gap-2 text-[13px]">
                  <Checkbox checked={f.send_to_board} onCheckedChange={(v) => set("send_to_board", v === true)} />
                  Enviar al tablero de seguimiento (primera etapa)
                </label>
              </div>

              {duplicates && (
                <div role="alert" className="mt-4 rounded-lg border border-warning/40 bg-warning-soft p-3 text-[13px]">
                  <p className="font-medium">Ya existen leads parecidos</p>
                  <ul className="mt-1.5 space-y-0.5 text-fg-muted">
                    {duplicates.map((d) => (
                      <li key={d.id}>
                        <a href={`/leads?lead=${d.id}`} target="_blank" rel="noreferrer" className="text-fg underline-offset-2 hover:underline">
                          {d.nombre}
                        </a>
                        {d.ciudad ? ` · ${d.ciudad}` : ""} · {REASON_LABEL[d.reason]}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-border px-6 py-4">
              <Button type="button" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              {duplicates ? (
                <Button type="button" variant="primary" disabled={create.isPending} onClick={() => create.mutate(true)}>
                  Crear de todas formas
                </Button>
              ) : (
                <Button type="submit" variant="primary" disabled={!canSubmit}>
                  {create.isPending ? "Creando…" : "Crear lead"}
                </Button>
              )}
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
