"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { LeadFilter, Selection } from "@/lib/leads/filters";
import { api } from "@/lib/utils";
import type { Facets, LeadListRow } from "@/server/leads/queries";
import type { BulkAction, UndoPayload } from "@/server/leads/mutations";

export type { Facets, LeadListRow };
export const PAGE_SIZE = 100;

export interface LeadsQueryInput {
  filter: LeadFilter;
  q: string;
  sort: { id: string; desc: boolean }[];
}

interface Page {
  rows: LeadListRow[];
  total: number;
  ms: number;
}

export function useLeads(input: LeadsQueryInput) {
  return useInfiniteQuery({
    queryKey: ["leads", input],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => api<Page>("/api/leads/query", { method: "POST", json: { ...input, offset: pageParam, limit: PAGE_SIZE }, signal }),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.rows.length, 0);
      const total = pages[0]?.total ?? 0;
      return last.rows.length === PAGE_SIZE && loaded < total ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

export function useFacets() {
  return useQuery({ queryKey: ["facets"], queryFn: () => api<Facets>("/api/leads/facets"), staleTime: 5 * 60_000 });
}

export interface UserLite {
  id: number;
  name: string;
  email: string;
  role: string;
  avatar_color: string;
}

export function useUsers() {
  return useQuery({ queryKey: ["users"], queryFn: () => api<UserLite[]>("/api/users"), staleTime: 10 * 60_000 });
}

export function useDebounced<T>(value: T, ms = 180): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

interface BulkResult {
  affected: number;
  skipped: number;
  undo: UndoPayload | null;
  tag?: { id: number; name: string; color: string };
}

/** Acción masiva con toast de confirmación y botón "Deshacer". */
export function useBulkAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { selection: Selection; action: BulkAction["action"]; label: string }) =>
      api<BulkResult>("/api/leads/bulk", { method: "POST", json: { selection: input.selection, action: input.action } }),
    onSuccess: (res, input) => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["lead"] });
      if (res.tag || input.action.type === "tag") qc.invalidateQueries({ queryKey: ["facets"] });
      const skipped = res.skipped ? ` · ${res.skipped} sin cambios` : "";
      toast.success(`${input.label}: ${res.affected.toLocaleString("es-ES")} leads${skipped}`, {
        action: res.undo
          ? {
              label: "Deshacer",
              onClick: async () => {
                await api("/api/leads/undo", { method: "POST", json: res.undo });
                qc.invalidateQueries({ queryKey: ["leads"] });
                qc.invalidateQueries({ queryKey: ["lead"] });
                toast("Acción deshecha");
              },
            }
          : undefined,
        duration: 8000,
      });
    },
    onError: (e: Error) => toast.error(e.message),
  });
}
