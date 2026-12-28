import "server-only";
import type postgres from "postgres";
import { z } from "zod";
import { ALL, type Amounts, type Scope } from "@/lib/country";
import { sql } from "@/server/db/client";
import { type LeadStats, scopeStats } from "@/server/import/postprocess";
import { inScope } from "@/server/leads/where";

/**
 * Métricas del dashboard. Definiciones (se muestran también en la interfaz):
 *  - Contactados: leads distintos con al menos una actividad de contacto (llamada, email, mensaje, visita, reunión) en el periodo.
 *  - Entradas al pipeline: leads cuya primera entrada en el tablero cae en el periodo (cohorte).
 *  - Embudo: de la cohorte, cuántos alcanzaron cada etapa abierta (según su historial) y cuántos se ganaron.
 *  - Tasa de respuesta: de la cohorte, % que pasó de la primera etapa abierta.
 *  - Reuniones: leads distintos con una actividad "reunión" o movidos a una etapa cuyo nombre contiene "reuni" en el periodo.
 *  - Ganados: leads distintos movidos a una etapa de tipo "ganada" en el periodo (y su valor).
 *  - Valor del pipeline: suma del valor estimado de los leads hoy en etapas abiertas (no depende del periodo).
 * Todo se calcula solo sobre los leads del ámbito activo (un país o todos). Los importes van por país porque
 * cada uno tiene su moneda y no se pueden sumar entre sí.
 *
 * Rendimiento: todo sale de UNA consulta. Con el pooler de Supabase cada consulta es una ida y
 * vuelta que no se puede solapar en la misma conexión, así que agruparlas es lo que más acelera.
 * Los totales de la base (por tipo, categoría, problema y provincia) se leen precalculados de lead_stats.
 */

export const dashboardQuerySchema = z.object({
  from: z.string().datetime({ offset: true }),
  to: z.string().datetime({ offset: true }),
  userId: z.coerce.number().int().positive().nullable().default(null),
});
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

const CONTACT_TYPES = ["llamada", "email", "mensaje", "visita", "reunion"];

type Frag = postgres.PendingQuery<postgres.Row[]>;

/** Subconsulta → array JSON ordenado. */
const jsonList = (q: Frag, order: string) => sql`(SELECT coalesce(json_agg(t ORDER BY ${sql.unsafe(order)}), '[]'::json) FROM (${q}) t)`;

interface Row {
  stats: Record<string, LeadStats> | null;
  current: Metrics;
  previous: Metrics;
  pipeline_by_prov: { code: string; n: number }[];
  contacted_by_prov: { code: string; n: number }[];
  stages: { id: number; name: string; color: string; position: number; kind: string }[];
  funnel_rows: { lead_id: number; reached: number }[];
  weekly: { week: string; contactos: number; entradas: number }[];
  sellers: { id: number; name: string; avatar_color: string; contactos: number; reuniones: number; asignados: number; ganados: number; valor_ganado: Amounts | null }[];
  lost_reasons: { reason: string; n: number }[];
  pipeline: { valor: Amounts | null; abiertos: number };
}
interface Metrics {
  contactados: number;
  reuniones: number;
  ganados: number;
  valor_ganado: Amounts | null;
}

export async function getDashboard(q: DashboardQuery, pais: Scope) {
  const here = inScope(sql, pais);
  // En "Todos" el desglose es por país; en un país, por provincia o departamento
  const place = pais === ALL ? sql`l.pais` : sql`l.provincia`;
  const fromD = new Date(q.from);
  const toD = new Date(q.to);
  const prevFromD = new Date(fromD.getTime() - (toD.getTime() - fromD.getTime()));
  const from = fromD.toISOString();
  const to = toD.toISOString();
  const prevFrom = prevFromD.toISOString();
  const userId = q.userId;
  const byAssigned = userId == null ? sql`` : sql`AND l.assigned_to = ${userId}`;
  const byUser = userId == null ? sql`` : sql`AND a.user_id = ${userId}`;
  const inPais = sql`JOIN leads l ON l.id = a.lead_id AND ${here}`;

  const metrics = (f: string, t: string) => sql`
    json_build_object(
      'contactados', (SELECT count(DISTINCT a.lead_id)::int FROM activities a ${inPais}
        WHERE a.type::text = ANY(${CONTACT_TYPES}) AND a.created_at >= ${f}::timestamptz AND a.created_at < ${t}::timestamptz ${byUser}),
      'reuniones', (SELECT count(DISTINCT a.lead_id)::int FROM activities a ${inPais}
        LEFT JOIN pipeline_stages s ON a.type = 'cambio_estado' AND s.id = (a.meta->>'to')::int
        WHERE a.created_at >= ${f}::timestamptz AND a.created_at < ${t}::timestamptz ${byUser}
          AND (a.type = 'reunion' OR s.name ILIKE '%reuni%')),
      'ganados', (SELECT count(DISTINCT a.lead_id)::int FROM activities a
        JOIN pipeline_stages s ON s.id = (a.meta->>'to')::int AND s.kind = 'won'
        JOIN leads l ON l.id = a.lead_id AND ${here}
        WHERE a.type = 'cambio_estado' AND a.created_at >= ${f}::timestamptz AND a.created_at < ${t}::timestamptz ${byAssigned}),
      'valor_ganado', (SELECT json_object_agg(x.pais, x.n) FROM (SELECT l.pais, sum(l.deal_value)::float AS n FROM leads l
        WHERE ${here} AND l.id IN (SELECT a.lead_id FROM activities a JOIN pipeline_stages s ON s.id = (a.meta->>'to')::int AND s.kind = 'won'
                       WHERE a.type = 'cambio_estado' AND a.created_at >= ${f}::timestamptz AND a.created_at < ${t}::timestamptz) ${byAssigned} GROUP BY 1) x)
    )`;

  // Embudo de la cohorte que entró al pipeline en el periodo
  const funnelQ = sql`
    WITH entries AS (
      SELECT lead_id, min(created_at) AS entered FROM activities WHERE type = 'cambio_estado' GROUP BY lead_id
    ), cohort AS (
      SELECT l.id, l.stage_id FROM leads l JOIN entries e ON e.lead_id = l.id
      WHERE ${here} AND e.entered >= ${from}::timestamptz AND e.entered < ${to}::timestamptz ${byAssigned}
    ), hist AS (
      SELECT a.lead_id, (a.meta->>'to')::int AS stage_id FROM activities a JOIN cohort c ON c.id = a.lead_id
      WHERE a.type = 'cambio_estado' AND a.meta->>'to' IS NOT NULL
      UNION ALL
      SELECT id, stage_id FROM cohort WHERE stage_id IS NOT NULL
    )
    SELECT h.lead_id, max(CASE WHEN s.kind = 'won' THEN 100000 WHEN s.kind = 'open' THEN s.position ELSE -1 END)::int AS reached
    FROM hist h JOIN pipeline_stages s ON s.id = h.stage_id
    GROUP BY h.lead_id`;

  // Serie semanal: contactos registrados y entradas al pipeline (lunes como inicio de semana)
  const weeklyQ = sql`
    WITH weeks AS (
      SELECT generate_series(date_trunc('week', ${from}::timestamptz), date_trunc('week', ${to}::timestamptz - interval '1 second'), interval '1 week') AS week
    ), c AS (
      SELECT date_trunc('week', a.created_at) AS week, count(*)::int AS n FROM activities a ${inPais}
      WHERE a.type::text = ANY(${CONTACT_TYPES}) AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz ${byUser}
      GROUP BY 1
    ), e AS (
      SELECT date_trunc('week', x.entered) AS week, count(*)::int AS n FROM (
        SELECT a.lead_id, min(a.created_at) AS entered FROM activities a WHERE a.type = 'cambio_estado' GROUP BY a.lead_id
      ) x JOIN leads l ON l.id = x.lead_id AND ${here}
      WHERE x.entered >= ${from}::timestamptz AND x.entered < ${to}::timestamptz ${byAssigned}
      GROUP BY 1
    )
    SELECT w.week, coalesce(c.n, 0) AS contactos, coalesce(e.n, 0) AS entradas
    FROM weeks w LEFT JOIN c ON c.week = w.week LEFT JOIN e ON e.week = w.week`;

  // Actividad por vendedor en el periodo
  const sellersQ = sql`
    SELECT u.id, u.name, u.avatar_color,
      (SELECT count(*)::int FROM activities a ${inPais} WHERE a.user_id = u.id AND a.type::text = ANY(${CONTACT_TYPES}) AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz) AS contactos,
      (SELECT count(*)::int FROM activities a ${inPais} WHERE a.user_id = u.id AND a.type = 'reunion' AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz) AS reuniones,
      (SELECT count(*)::int FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id AND s.kind = 'open' WHERE l.assigned_to = u.id AND ${here}) AS asignados,
      (SELECT count(DISTINCT a.lead_id)::int FROM activities a JOIN pipeline_stages s ON s.id = (a.meta->>'to')::int AND s.kind = 'won'
         JOIN leads l ON l.id = a.lead_id AND ${here}
         WHERE a.type = 'cambio_estado' AND l.assigned_to = u.id AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz) AS ganados,
      (SELECT json_object_agg(x.pais, x.n) FROM (SELECT l.pais, sum(l.deal_value)::float AS n FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id AND s.kind = 'won'
         WHERE l.assigned_to = u.id AND ${here} AND l.stage_changed_at >= ${from}::timestamptz AND l.stage_changed_at < ${to}::timestamptz GROUP BY 1) x) AS valor_ganado
    FROM users u WHERE u.active AND u.role <> 'lectura' ${userId == null ? sql`` : sql`AND u.id = ${userId}`}`;

  const lostQ = sql`
    SELECT coalesce(nullif(a.meta->>'reason', ''), 'Sin motivo') AS reason, count(DISTINCT a.lead_id)::int AS n
    FROM activities a JOIN pipeline_stages s ON s.id = (a.meta->>'to')::int AND s.kind = 'lost'
    ${inPais}
    WHERE a.type = 'cambio_estado' AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz ${byAssigned}
    GROUP BY 1`;

  const [row] = await sql<Row[]>`
    SELECT
      (SELECT json_object_agg(l.pais, l.data) FROM lead_stats l WHERE ${here}) AS stats,
      ${metrics(from, to)} AS current,
      ${metrics(prevFrom, from)} AS previous,
      ${jsonList(sql`SELECT ${place} AS code, count(*)::int AS n FROM leads l WHERE ${here} AND l.stage_id IS NOT NULL GROUP BY 1`, "code")} AS pipeline_by_prov,
      ${jsonList(sql`
        SELECT ${place} AS code, count(DISTINCT a.lead_id)::int AS n FROM activities a ${inPais}
        WHERE a.type::text = ANY(${CONTACT_TYPES}) AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz ${byUser}
        GROUP BY 1`, "code")} AS contacted_by_prov,
      ${jsonList(sql`SELECT id, name, color, position, kind FROM pipeline_stages`, "position, id")} AS stages,
      ${jsonList(funnelQ, "lead_id")} AS funnel_rows,
      ${jsonList(weeklyQ, "week")} AS weekly,
      ${jsonList(sellersQ, "contactos DESC, name")} AS sellers,
      ${jsonList(lostQ, "n DESC, reason")} AS lost_reasons,
      (SELECT json_build_object('valor', json_object_agg(x.pais, x.valor), 'abiertos', coalesce(sum(x.n), 0)::int) FROM (
         SELECT l.pais, coalesce(sum(l.deal_value), 0)::float AS valor, count(*)::int AS n
         FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id AND s.kind = 'open'
         WHERE ${here} ${byAssigned} GROUP BY 1) x) AS pipeline`;
  const r = row!;
  const stats = await scopeStats(sql, pais, r.stats);
  const { current, previous, stages, funnel_rows: funnelRows } = r;

  // Embudo: etapas abiertas en orden + "Ganado" (todas las etapas de tipo ganada juntas)
  const openStages = stages.filter((s) => s.kind === "open");
  const funnel = [
    ...openStages.map((s) => ({ id: s.id, name: s.name, count: funnelRows.filter((x) => x.reached >= s.position).length })),
    { id: -1, name: stages.find((s) => s.kind === "won")?.name ?? "Ganado", count: funnelRows.filter((x) => x.reached >= 100000).length },
  ];
  const cohort = funnelRows.length;
  const responded = openStages[1] ? funnel[1]!.count : 0;

  const inPipeline = new Map(r.pipeline_by_prov.map((p) => [p.code, p.n]));
  const contacted = new Map(r.contacted_by_prov.map((p) => [p.code, p.n]));
  const toKeyN = (xs: { value: string; count: number }[]) => xs.map((x) => ({ key: x.value, n: x.count }));

  return {
    period: { from, to, prevFrom },
    kpis: {
      totalLeads: stats.base.total,
      conEmail: stats.base.con_email,
      conTelefono: stats.base.con_telefono,
      contactados: current.contactados,
      contactadosPrev: previous.contactados,
      tasaRespuesta: cohort ? responded / cohort : null,
      cohorte: cohort,
      reuniones: current.reuniones,
      reunionesPrev: previous.reuniones,
      ganados: current.ganados,
      ganadosPrev: previous.ganados,
      valorGanado: current.valor_ganado ?? {},
      valorPipeline: r.pipeline.valor ?? {},
      abiertos: r.pipeline.abiertos,
    },
    funnel,
    weekly: r.weekly.map((w) => ({ week: new Date(w.week).toISOString(), contactos: w.contactos, entradas: w.entradas })),
    provinces: (pais === ALL ? (stats.pais ?? []) : stats.provincia).map((p) => ({
      code: p.value,
      name: p.label,
      total: p.count,
      fallo: p.fallo,
      contactables: p.contactables,
      contactados: contacted.get(p.value) ?? 0,
      en_pipeline: inPipeline.get(p.value) ?? 0,
    })),
    types: toKeyN(stats.tipo_lead),
    macros: toKeyN(stats.macro_categoria),
    problems: toKeyN(stats.problemas),
    sellers: r.sellers.map((s) => ({ ...s, valor_ganado: s.valor_ganado ?? {} })),
    lostReasons: r.lost_reasons,
  };
}
export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;
