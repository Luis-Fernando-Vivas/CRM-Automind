"use client";

import { CalendarDays, Inbox, KanbanSquare, Rows3, Search, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/app/empty-state";
import { useCanEdit } from "@/components/app/session-context";
import { LeadDrawer, LostReasonDialog } from "@/components/leads/lead-drawer";
import { useDebounced, useUsers } from "@/components/leads/use-leads";
import { Button } from "@/components/ui/button";
import { Input, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { BoardTable } from "./board-table";
import { FollowUpCalendar } from "./calendar";
import { hasAmount, sumAmounts } from "@/lib/country";
import { dueState, useMoneyFormat } from "./follow-up";
import { Kanban, type DropResult } from "./kanban";
import { StageEditor } from "./stage-editor";
import { TodayInbox } from "./today-inbox";
import { type BoardFilters, type BoardLead, useBoard, useBoardSummary, useMoveLead, usePatchBoardLead } from "./use-board";

const VIEWS = [
  { id: "kanban", label: "Kanban", icon: KanbanSquare },
  { id: "tabla", label: "Tabla", icon: Rows3 },
  { id: "calendario", label: "Calendario", icon: CalendarDays },
  { id: "hoy", label: "Hoy", icon: Inbox },
] as const;
type View = (typeof VIEWS)[number]["id"];

const ASSIGNED: { id: BoardFilters["assigned"]; label: string }[] = [
  { id: "all", label: "Todos" },
  { id: "me", label: "Míos" },
  { id: "none", label: "Sin asignar" },
];

export function SeguimientoView() {
  const canEdit = useCanEdit();
  const money = useMoneyFormat();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const view = (VIEWS.some((v) => v.id === params.get("view")) ? params.get("view") : "kanban") as View;
  const openId = params.get("lead") ? Number(params.get("lead")) : null;

  const [q, setQ] = useState("");
  const [assigned, setAssigned] = useState<BoardFilters["assigned"]>("all");
  const filters = useMemo<BoardFilters>(() => ({ assigned, q: "" }), [assigned]);
  const dq = useDebounced(q, 160);
  const fullFilters = useMemo<BoardFilters>(() => ({ ...filters, q: dq }), [filters, dq]);

  const board = useBoard(fullFilters);
  const summary = useBoardSummary();
  const { data: usersRaw = [] } = useUsers();
  const users = useMemo(() => usersRaw.map((u) => ({ id: u.id, name: u.name, avatar_color: u.avatar_color })), [usersRaw]);
  const move = useMoveLead(fullFilters);
  const patch = usePatchBoardLead(fullFilters);
  const [pendingLost, setPendingLost] = useState<(DropResult & { label: string }) | null>(null);

  const setParam = useCallback(
    (k: string, v: string | null) => {
      const sp = new URLSearchParams(params.toString());
      if (v == null) sp.delete(k);
      else sp.set(k, v);
      router.replace(`${pathname}${sp.size ? `?${sp}` : ""}`, { scroll: false });
    },
    [params, pathname, router],
  );
  const openLead = useCallback((id: number | null) => setParam("lead", id == null ? null : String(id)), [setParam]);

  const stages = board.data?.stages ?? [];
  const leads = board.data?.leads ?? [];
  const stageById = useMemo(() => new Map(stages.map((s) => [s.id, s])), [stages]);
  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const l of leads) m.set(l.stage_id, (m.get(l.stage_id) ?? 0) + 1);
    return m;
  }, [leads]);
  const openValue = sumAmounts(leads.filter((l) => stageById.get(l.stage_id)?.kind === "open"));
  const overdueVisible = leads.filter((l) => stageById.get(l.stage_id)?.kind === "open" && dueState(l.next_follow_up_at) === "overdue").length;

  const drop = (r: DropResult) => {
    const stage = stageById.get(r.stageId);
    const lead = leads.find((l) => l.id === r.leadId);
    if (!stage || !lead) return;
    const label = `${lead.nombre} → ${stage.name}`;
    if (stage.kind === "lost" && lead.stage_id !== r.stageId) {
      setPendingLost({ ...r, label });
      return;
    }
    move.mutate({ ...r, label });
  };

  const changeStage = (lead: BoardLead, stageId: number) => {
    const others = leads.filter((l) => l.stage_id === stageId).sort((a, b) => (a.board_position ?? 0) - (b.board_position ?? 0));
    const last = others[others.length - 1];
    drop({ leadId: lead.id, stageId, beforeId: last?.id ?? null, afterId: null, optimisticPosition: (last?.board_position ?? Date.now() / 1000) + 1024 });
  };

  const navigate = (dir: 1 | -1) => {
    const ordered = [...leads].sort((a, b) => (stageById.get(a.stage_id)?.position ?? 0) - (stageById.get(b.stage_id)?.position ?? 0) || (a.board_position ?? 0) - (b.board_position ?? 0));
    const i = ordered.findIndex((l) => l.id === openId);
    const next = ordered[i + dir];
    if (next) openLead(next.id);
  };

  const totalInPipeline = summary.data?.total ?? 0;
  const empty = !board.isLoading && leads.length === 0 && !dq && assigned === "all";

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-border bg-bg px-4 md:px-6">
        <div className="flex flex-wrap items-center gap-3 py-3">
          <h1 className="text-[16px] font-medium">Seguimiento</h1>
          <div className="flex items-center gap-3 font-mono text-[12px] text-fg-muted">
            <span>{leads.length} en pipeline</span>
            {hasAmount(openValue) && <span className="text-fg">{money.total(openValue)} abiertos</span>}
            {overdueVisible > 0 && <span className="text-danger">{overdueVisible} vencidos</span>}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" aria-label="Buscar en el pipeline" className="h-8 w-44 pl-8 md:w-56" />
            </div>
            <div role="radiogroup" aria-label="Responsable" className="hidden items-center rounded-lg border border-border bg-surface p-0.5 sm:flex">
              <Users className="mx-1.5 size-3.5 text-fg-subtle" />
              {ASSIGNED.map((a) => (
                <button
                  key={a.id}
                  role="radio"
                  aria-checked={assigned === a.id}
                  onClick={() => setAssigned(a.id)}
                  className={cn("h-6 rounded-md px-2 text-[12px] transition-colors", assigned === a.id ? "bg-surface-3 text-fg" : "text-fg-muted hover:text-fg")}
                >
                  {a.label}
                </button>
              ))}
            </div>
            {canEdit && stages.length > 0 && <StageEditor stages={stages} counts={counts} />}
          </div>
        </div>
        <nav role="tablist" aria-label="Vistas" className="-mb-px flex gap-4">
          {VIEWS.map((v) => {
            const badge = v.id === "hoy" ? (summary.data?.overdue ?? 0) + (summary.data?.today ?? 0) : 0;
            return (
              <button
                key={v.id}
                role="tab"
                aria-selected={view === v.id}
                onClick={() => setParam("view", v.id === "kanban" ? null : v.id)}
                className={cn("flex h-10 items-center gap-2 border-b-2 text-[14px] transition-colors", view === v.id ? "border-fg text-fg" : "border-transparent text-fg-muted hover:text-fg")}
              >
                <v.icon className="size-4" />
                {v.label}
                {badge > 0 && <span className={cn("font-mono text-[12px]", (summary.data?.overdue ?? 0) > 0 ? "text-danger" : "text-fg-subtle")}>{badge}</span>}
              </button>
            );
          })}
        </nav>
      </header>

      <div className="min-h-0 flex-1">
        {board.isLoading ? (
          <div className="flex gap-3 p-6">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="w-[296px] shrink-0 space-y-2 rounded-2xl bg-surface-2/60 p-3">
                <Skeleton className="h-4 w-28" />
                {Array.from({ length: 3 }, (_, j) => (
                  <Skeleton key={j} className="h-28 w-full rounded-xl" />
                ))}
              </div>
            ))}
          </div>
        ) : empty ? (
          <EmptyState
            className="h-full"
            icon={<KanbanSquare />}
            title="El pipeline está vacío"
            description={totalInPipeline === 0 ? "Selecciona leads en el explorador y usa «Enviar al tablero» para empezar a darles seguimiento" : "No hay leads que coincidan con estos filtros"}
            action={
              <Button asChild variant="primary">
                <Link href="/leads">Ir a Leads</Link>
              </Button>
            }
          />
        ) : view === "kanban" ? (
          <Kanban stages={stages} leads={leads} users={users} canEdit={canEdit} onOpen={openLead} onDrop={drop} />
        ) : view === "tabla" ? (
          <BoardTable stages={stages} leads={leads} users={users} canEdit={canEdit} onOpen={openLead} onPatch={(id, p) => patch.mutate({ id, patch: p })} onStageChange={changeStage} />
        ) : view === "calendario" ? (
          <FollowUpCalendar leads={leads} stages={stages} onOpen={openLead} />
        ) : (
          <TodayInbox
            leads={leads}
            stages={stages}
            users={users}
            canEdit={canEdit}
            onOpen={openLead}
            onReschedule={(id, iso) => {
              patch.mutate({ id, patch: { next_follow_up_at: iso } });
              toast("Seguimiento pospuesto");
            }}
          />
        )}
      </div>

      <LeadDrawer leadId={openId} onClose={() => openLead(null)} onNavigate={navigate} />
      <LostReasonDialog
        open={pendingLost != null}
        onCancel={() => {
          setPendingLost(null);
          board.refetch();
        }}
        onConfirm={(reason) => {
          if (pendingLost) move.mutate({ ...pendingLost, lostReason: reason });
          setPendingLost(null);
        }}
      />
    </div>
  );
}
