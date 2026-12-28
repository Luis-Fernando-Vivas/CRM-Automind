"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "radix-ui";
import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { useCountry } from "@/components/app/country-context";
import { Button } from "@/components/ui/button";
import { Checkbox, Textarea } from "@/components/ui/primitives";
import { ALL, COUNTRY_META, DEFAULT_PAIS, type Scope } from "@/lib/country";
import type { CreateLeadResult, DuplicateCandidate } from "@/server/leads/create";
import { EMPTY_FIELDS, FormField, isLeadFormValid, type LeadFields, LeadFormFields } from "./lead-form";

interface FormState extends LeadFields {
  nota: string;
  assign_to_me: boolean;
  send_to_board: boolean;
}

const REASON_LABEL: Record<DuplicateCandidate["reason"], string> = { email: "mismo email", telefono: "mismo teléfono", nombre: "mismo nombre" };

const emptyForm = (scope: Scope): FormState => ({ ...EMPTY_FIELDS, pais: scope === ALL ? DEFAULT_PAIS : scope, nota: "", assign_to_me: true, send_to_board: false });

/** Alta manual de un lead (por defecto en el país activo). Al crear, abre su ficha. */
export function NewLeadDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (id: number) => void }) {
  const { pais } = useCountry();
  const qc = useQueryClient();
  const [f, setF] = useState<FormState>(() => emptyForm(pais));
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[] | null>(null);

  useEffect(() => {
    if (open) {
      setF(emptyForm(pais));
      setDuplicates(null);
    }
  }, [open, pais]);
  // Cambiar cualquier dato invalida el aviso de duplicados
  const set = (patch: Partial<FormState>) => {
    setF((s) => ({ ...s, ...patch }));
    setDuplicates(null);
  };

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
      qc.invalidateQueries({ queryKey: ["countries"] });
      qc.invalidateQueries({ queryKey: ["board"] });
      const notes = [...(pais !== ALL && f.pais !== pais ? [`Está en ${COUNTRY_META[f.pais].name}`] : []), ...res.warnings];
      toast.success(`Lead «${f.nombre.trim()}» creado`, { description: notes.length ? notes.join(" · ") : undefined });
      onOpenChange(false);
      onCreated(res.id);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const canSubmit = isLeadFormValid(f) && !create.isPending;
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
                Se crea en {COUNTRY_META[f.pais].name}. Teléfono, web y redes se normalizan igual que en una importación.
              </Dialog.Description>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              <LeadFormFields value={f} onChange={set} />
              <FormField label="Nota inicial" className="mt-3">
                <Textarea rows={3} value={f.nota} onChange={(e) => set({ nota: e.target.value })} placeholder="Cómo llegó este lead, contexto…" />
              </FormField>

              <div className="mt-4 flex flex-col gap-2">
                <label className="flex items-center gap-2 text-[13px]">
                  <Checkbox checked={f.assign_to_me} onCheckedChange={(v) => set({ assign_to_me: v === true })} />
                  Asignármelo
                </label>
                <label className="flex items-center gap-2 text-[13px]">
                  <Checkbox checked={f.send_to_board} onCheckedChange={(v) => set({ send_to_board: v === true })} />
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
