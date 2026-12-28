"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "radix-ui";
import { type FormEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { COUNTRY_META, hasRegionCatalog, type Pais } from "@/lib/country";
import { api } from "@/lib/utils";
import { NO_REGION } from "@/server/import/mapping";
import type { UpdateLeadResult } from "@/server/leads/update";
import { isLeadFormValid, type LeadFields, LeadFormFields } from "./lead-form";

export interface EditableLead {
  id: number;
  nombre: string;
  pais: Pais;
  provincia: string;
  ciudad: string | null;
  direccion: string | null;
  postal: string | null;
  postal_raw: string | null;
  categoria_valor: string | null;
  categoria_label: string;
  tipo_lead: string;
  web: string | null;
  email: string | null;
  telefono_e164: string | null;
  telefono_raw: string | null;
  telefono_ext: string | null;
  telefonos_extra: string[];
  facebook_url: string | null;
  facebook_raw: string | null;
  instagram_url: string | null;
  instagram_raw: string | null;
}

function toFields(l: EditableLead): LeadFields {
  const main = l.telefono_e164 && `${l.telefono_e164}${l.telefono_ext ? ` ext. ${l.telefono_ext}` : ""}`;
  return {
    pais: l.pais,
    nombre: l.nombre,
    provincia: l.provincia === NO_REGION && !hasRegionCatalog(l.pais) ? "" : l.provincia,
    ciudad: l.ciudad ?? "",
    direccion: l.direccion ?? "",
    postal: l.postal ?? l.postal_raw ?? "",
    categoria: l.categoria_valor ?? "",
    tipo_lead: l.tipo_lead,
    web: l.web ?? "",
    email: l.email ?? "",
    telefono: main ? [main, ...l.telefonos_extra].join("; ") : (l.telefono_raw ?? ""),
    facebook: l.facebook_url ?? l.facebook_raw ?? "",
    instagram: l.instagram_url ?? l.instagram_raw ?? "",
  };
}

/** Edición de los datos del negocio. Se monta al abrir, con los valores actuales del lead. */
export function EditLeadDialog({ lead, onClose }: { lead: EditableLead; onClose: () => void }) {
  const qc = useQueryClient();
  const [initial] = useState(() => toFields(lead));
  const [f, setF] = useState(initial);
  const currentCategory = useMemo(
    () => (lead.categoria_valor ? { value: lead.categoria_valor, label: lead.categoria_label } : undefined),
    [lead.categoria_valor, lead.categoria_label],
  );

  // Solo se envía lo que ha cambiado; vacío = borrar el valor
  const diff: Record<string, string | null> = {};
  for (const k of Object.keys(f) as (keyof LeadFields)[]) {
    const v = f[k].trim();
    if (v !== initial[k].trim()) diff[k] = v || null;
  }
  const dirty = Object.keys(diff).length > 0;

  const save = useMutation({
    mutationFn: () => api<Omit<UpdateLeadResult, "stalePaises">>(`/api/leads/${lead.id}`, { method: "PUT", json: diff }),
    onSuccess: (res) => {
      for (const key of ["lead", "leads", "facets", "countries", "board", "board-summary", "dashboard", "palette-leads"]) qc.invalidateQueries({ queryKey: [key] });
      const notes = [...(res.pais !== lead.pais ? [`Ahora está en ${COUNTRY_META[res.pais].name}`] : []), ...res.warnings];
      toast.success("Datos guardados", { description: notes.length ? notes.join(" · ") : undefined });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const canSubmit = dirty && isLeadFormValid(f) && !save.isPending;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (canSubmit) save.mutate();
  };

  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Content
          onEscapeKeyDown={(e) => e.stopPropagation()}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[94vw] max-w-xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-border bg-surface shadow-lg animate-pop"
        >
          <form onSubmit={submit} className="flex min-h-0 flex-col">
            <div className="px-6 pt-6">
              <Dialog.Title className="text-[16px] font-medium">Editar datos</Dialog.Title>
              <Dialog.Description className="mt-1 text-[14px] text-fg-muted">
                Lo que cambies aquí se conserva aunque vuelvas a importar el archivo.
              </Dialog.Description>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              <LeadFormFields value={f} onChange={(p) => setF((s) => ({ ...s, ...p }))} currentCategory={currentCategory} />
            </div>
            <div className="flex justify-end gap-2 border-t border-border px-6 py-4">
              <Button type="button" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" variant="primary" disabled={!canSubmit}>
                {save.isPending ? "Guardando…" : "Guardar cambios"}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
