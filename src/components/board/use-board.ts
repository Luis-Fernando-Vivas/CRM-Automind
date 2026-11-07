"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/utils";
import type { BoardLead, BoardStage } from "@/server/board";

export type { BoardLead, BoardStage };

export interface BoardData {
  stages: BoardStage[];
  leads: BoardLead[];
}

export interface BoardFilters {
  assigned: "all" | "me" | "none";
  q: string;
}

export const boardKey = (f: BoardFilters) => ["board", f] as const;

export function useBoard(f: BoardFilters) {
  return useQuery({
    queryKey: boardKey(f),
    queryFn: ({ signal }) => api<BoardData>(`/api/board?assigned=${f.assigned}&q=${encodeURIComponent(f.q)}`, { signal }),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

export interface BoardSummary {
  overdue: number;
  today: number;
  mine_overdue: number;
  mine_today: number;
  total: number;
}

export function useBoardSummary() {
  return useQuery({ queryKey: ["board-summary"], queryFn: () => api<BoardSummary>("/api/board/summary"), refetchInterval: 60_000, staleTime: 30_000 });
}

/** Invalida todo lo que muestra el estado de un lead en el CRM. */
export function useInvalidateCrm() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["board"] });
    qc.invalidateQueries({ queryKey: ["board-summary"] });
    qc.invalidateQueries({ queryKey: ["leads"] });
    qc.invalidateQueries({ queryKey: ["lead"] });
  };
}

export interface MoveInput {
  leadId: number;
  stageId: number;
  beforeId: number | null;
  afterId: number | null;
  lostReason?: string | null;
  /** Posición provisional calculada en el cliente para la actualización optimista. */
  optimisticPosition: number;
  label?: string;
}

/** Mueve una tarjeta con actualización optimista y "Deshacer" en el aviso. */
export function useMoveLead(filters: BoardFilters) {
  const qc = useQueryClient();
  const invalidate = useInvalidateCrm();
  const key = boardKey(filters);
  return useMutation({
    mutationFn: (m: MoveInput) =>
      api<{ position: number; previous: { stageId: number | null; position: number | null } }>("/api/board/move", {
        method: "POST",
        json: { leadId: m.leadId, stageId: m.stageId, beforeId: m.beforeId, afterId: m.afterId, lostReason: m.lostReason ?? null },
      }),
    onMutate: async (m) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<BoardData>(key);
      if (prev) {
        qc.setQueryData<BoardData>(key, {
          ...prev,
          leads: prev.leads.map((l) => (l.id === m.leadId ? { ...l, stage_id: m.stageId, board_position: m.optimisticPosition, lost_reason: m.lostReason ?? l.lost_reason } : l)),
        });
      }
      return { prev };
    },
    onError: (e: Error, _m, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      toast.error(e.message);
    },
    onSuccess: (res, m) => {
      const prevStage = res.previous.stageId;
      if (m.label && prevStage != null && prevStage !== m.stageId) {
        toast(m.label, {
          action: {
            label: "Deshacer",
            onClick: async () => {
              await api("/api/leads/" + m.leadId, { method: "PATCH", json: { stage_id: prevStage, lost_reason: null } });
              invalidate();
            },
          },
        });
      }
    },
    onSettled: () => invalidate(),
  });
}

/** Edición en línea de un campo del lead con actualización optimista en el tablero. */
export function usePatchBoardLead(filters: BoardFilters) {
  const qc = useQueryClient();
  const invalidate = useInvalidateCrm();
  const key = boardKey(filters);
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: Partial<BoardLead> & { tag_ids?: number[] } }) => {
      // En el cliente el valor viaja como texto (numeric de Postgres); la API espera número
      const body: Record<string, unknown> = { ...patch };
      if ("deal_value" in patch) body.deal_value = patch.deal_value == null ? null : Number(patch.deal_value);
      return api(`/api/leads/${id}`, { method: "PATCH", json: body });
    },
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<BoardData>(key);
      if (prev) qc.setQueryData<BoardData>(key, { ...prev, leads: prev.leads.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
      return { prev };
    },
    onError: (e: Error, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      toast.error(e.message);
    },
    onSettled: () => invalidate(),
  });
}
