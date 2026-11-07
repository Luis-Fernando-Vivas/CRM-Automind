"use client";

import { useMutation } from "@tanstack/react-query";
import { Ban, Mail, MapPin, MessageSquare, Phone, PhoneCall } from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger, Textarea } from "@/components/ui/primitives";
import { api, cn } from "@/lib/utils";
import { followUpIn } from "./follow-up";
import { useInvalidateCrm } from "./use-board";

const TYPES = [
  { value: "llamada", label: "Llamada", icon: Phone, outcomes: ["Contestó", "No contesta", "Buzón de voz", "Número erróneo"] },
  { value: "email", label: "Email", icon: Mail, outcomes: ["Enviado", "Respondió", "Rebotado"] },
  { value: "mensaje", label: "Mensaje", icon: MessageSquare, outcomes: ["Enviado", "Respondió"] },
  { value: "visita", label: "Visita", icon: MapPin, outcomes: ["Realizada", "Cerrado", "Sin responsable"] },
] as const;

const NEXT = [
  { label: "Mañana", days: 1 },
  { label: "En 3 días", days: 3 },
  { label: "En 1 semana", days: 7 },
  { label: "En 2 semanas", days: 14 },
] as const;

/** Registro de contacto en un clic: tipo, resultado, nota y próximo seguimiento. Actualiza la fecha de último contacto. */
export function QuickLog({ leadId, leadName, doNotContact, trigger }: { leadId: number; leadName: string; doNotContact: boolean; trigger?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<(typeof TYPES)[number]["value"]>("llamada");
  const [outcome, setOutcome] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [next, setNext] = useState<number | null>(3);
  const invalidate = useInvalidateCrm();

  const log = useMutation({
    mutationFn: () =>
      api(`/api/leads/${leadId}/activities`, {
        method: "POST",
        json: { type, outcome, body: note.trim() || null, mentions: [], ...(next != null ? { next_follow_up_at: followUpIn(next) } : {}) },
      }),
    onSuccess: () => {
      toast.success(`Contacto registrado con ${leadName}`, { description: next != null ? `Próximo seguimiento: ${NEXT.find((n) => n.days === next)?.label.toLowerCase()}` : undefined });
      setOpen(false);
      setOutcome(null);
      setNote("");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const current = TYPES.find((t) => t.value === type)!;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger ?? (
          <Button size="icon-xs" variant="ghost" aria-label={`Registrar contacto con ${leadName}`} title="Registrar contacto" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
            <PhoneCall />
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        {doNotContact ? (
          <div className="flex items-start gap-2 p-4 text-[13px] text-fg-muted">
            <Ban className="mt-0.5 size-4 shrink-0 text-danger" />
            Este lead está marcado como «No contactar» (CASL). Retira la marca en su ficha para registrar contactos
          </div>
        ) : (
          <div className="space-y-3 p-3">
            <div className="text-[13px] text-fg-subtle">Registrar contacto</div>
            <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Tipo de contacto">
              {TYPES.map((t) => (
                <button
                  key={t.value}
                  role="radio"
                  aria-checked={type === t.value}
                  onClick={() => (setType(t.value), setOutcome(null))}
                  className={cn("flex h-14 flex-col items-center justify-center gap-1 rounded-lg border text-[12px] transition-colors", type === t.value ? "border-accent bg-accent-soft text-accent-soft-fg" : "border-border text-fg-muted hover:bg-surface-2")}
                >
                  <t.icon className="size-4" />
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1">
              {current.outcomes.map((o) => (
                <button
                  key={o}
                  onClick={() => setOutcome(outcome === o ? null : o)}
                  className={cn("h-6 rounded-md border px-2 text-[12px] transition-colors", outcome === o ? "border-accent bg-accent-soft text-accent-soft-fg" : "border-border text-fg-muted hover:bg-surface-2")}
                >
                  {o}
                </button>
              ))}
            </div>
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota (opcional)" aria-label="Nota" />
            <div>
              <div className="mb-1.5 text-[12px] text-fg-subtle">Próximo seguimiento</div>
              <div className="flex flex-wrap gap-1">
                {NEXT.map((n) => (
                  <button
                    key={n.days}
                    onClick={() => setNext(next === n.days ? null : n.days)}
                    className={cn("h-6 rounded-md border px-2 text-[12px] transition-colors", next === n.days ? "border-accent bg-accent-soft text-accent-soft-fg" : "border-border text-fg-muted hover:bg-surface-2")}
                  >
                    {n.label}
                  </button>
                ))}
              </div>
            </div>
            <Button variant="primary" className="w-full" disabled={log.isPending} onClick={() => log.mutate()}>
              Registrar {current.label.toLowerCase()}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
