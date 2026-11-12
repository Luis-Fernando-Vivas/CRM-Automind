import "server-only";
import { z } from "zod";
import type { Pais } from "@/lib/country";
import { sql } from "@/server/db/client";

/**
 * Métricas del dashboard. Definiciones (se muestran también en la interfaz):
 *  - Contactados: leads distintos con al menos una actividad de contacto (llamada, email, mensaje, visita, reunión) en el periodo.
 *  - Entradas al pipeline: leads cuya primera entrada en el tablero cae en el periodo (cohorte).
 *  - Embudo: de la cohorte, cuántos alcanzaron cada etapa abierta (según su historial) y cuántos se ganaron.
 *  - Tasa de respuesta: de la cohorte, % que pasó de la primera etapa abierta.
 *  - Reuniones: leads distintos con una actividad "reunión" o movidos a una etapa cuyo nombre contiene "reuni" en el periodo.
 *  - Ganados: leads distintos movidos a una etapa de tipo "ganada" en el periodo (y su valor).
 *  - Valor del pipeline: suma del valor estimado de los leads hoy en etapas abiertas (no depende del periodo).
 * Todo se calcula solo sobre los leads del país activo.
 */

export const dashboardQuerySchema = z.object({
  from: z.string().datetime({ offset: true }),
  to: z.string().datetime({ offset: true }),
  userId: z.coerce.number().int().positive().nullable().default(null),
});
export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

const CONTACT_TYPES = ["llamada", "email", "mensaje", "visita", "reunion"];

async function periodMetrics(from: string, to: string, userId: number | null, pais: Pais) {
  const inPais = sql`JOIN leads l ON l.id = a.lead_id AND l.pais = ${pais}`;
  const byUser = userId == null ? sql`` : sql`AND a.user_id = ${userId}`;
  const byAssigned = userId == null ? sql`` : sql`AND l.assigned_to = ${userId}`;
  const [row] = await sql<{ contactados: number; reuniones: number; ganados: number; valor_ganado: string | null }[]>`
    SELECT
      (SELECT count(DISTINCT a.lead_id)::int FROM activities a ${inPais}
        WHERE a.type::text = ANY(${CONTACT_TYPES}) AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz ${byUser}) AS contactados,
      (SELECT count(DISTINCT a.lead_id)::int FROM activities a ${inPais}
        LEFT JOIN pipeline_stages s ON a.type = 'cambio_estado' AND s.id = (a.meta->>'to')::int
        WHERE a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz ${byUser}
          AND (a.type = 'reunion' OR s.name ILIKE '%reuni%')) AS reuniones,
      (SELECT count(DISTINCT a.lead_id)::int FROM activities a
        JOIN pipeline_stages s ON s.id = (a.meta->>'to')::int AND s.kind = 'won'
        JOIN leads l ON l.id = a.lead_id AND l.pais = ${pais}
        WHERE a.type = 'cambio_estado' AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz ${byAssigned}) AS ganados,
      (SELECT sum(l.deal_value) FROM leads l
        WHERE l.pais = ${pais} AND l.id IN (SELECT a.lead_id FROM activities a JOIN pipeline_stages s ON s.id = (a.meta->>'to')::int AND s.kind = 'won'
                       WHERE a.type = 'cambio_estado' AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz) ${byAssigned}) AS valor_ganado`;
  return {
    contactados: row?.contactados ?? 0,
    reuniones: row?.reuniones ?? 0,
    ganados: row?.ganados ?? 0,
    valorGanado: Number(row?.valor_ganado ?? 0),
  };
}

export async function getDashboard(q: DashboardQuery, pais: Pais) {
  const fromD = new Date(q.from);
  const toD = new Date(q.to);
  const prevFromD = new Date(fromD.getTime() - (toD.getTime() - fromD.getTime()));
  const from = fromD.toISOString();
  const to = toD.toISOString();
  const prevFrom = prevFromD.toISOString();
  const userId = q.userId;
  const byAssigned = userId == null ? sql`` : sql`AND l.assigned_to = ${userId}`;
  const byUser = userId == null ? sql`` : sql`AND a.user_id = ${userId}`;

  const [current, previous, base, provinces, types, macros, problems, stages, funnelRows, weekly, sellers, lostReasons, pipeline] = await Promise.all([
    periodMetrics(from, to, userId, pais),
    periodMetrics(prevFrom, from, userId, pais),

    sql<{ total: number; con_email: number; con_telefono: number; fallo: number }[]>`
      SELECT count(*)::int AS total, count(*) FILTER (WHERE has_email)::int AS con_email,
             count(*) FILTER (WHERE has_phone)::int AS con_telefono,
             count(*) FILTER (WHERE tipo_lead = 'fallo_privacidad')::int AS fallo
      FROM leads WHERE pais = ${pais}`,

    sql<{ code: string; name: string; total: number; fallo: number; contactables: number; en_pipeline: number }[]>`
      SELECT provincia AS code, min(region) AS name, count(*)::int AS total,
             count(*) FILTER (WHERE tipo_lead = 'fallo_privacidad')::int AS fallo,
             count(*) FILTER (WHERE has_email OR has_phone)::int AS contactables,
             count(*) FILTER (WHERE stage_id IS NOT NULL)::int AS en_pipeline
      FROM leads WHERE pais = ${pais} GROUP BY provincia ORDER BY total DESC`,

    sql<{ key: string; n: number }[]>`SELECT tipo_lead::text AS key, count(*)::int AS n FROM leads WHERE pais = ${pais} GROUP BY 1 ORDER BY 2 DESC`,
    sql<{ key: string; n: number }[]>`SELECT macro_categoria AS key, count(*)::int AS n FROM leads WHERE pais = ${pais} GROUP BY 1 ORDER BY 2 DESC`,
    sql<{ key: string; n: number }[]>`SELECT p AS key, count(*)::int AS n FROM leads, unnest(problemas) p WHERE pais = ${pais} GROUP BY 1 ORDER BY 2 DESC`,

    sql<{ id: number; name: string; color: string; position: number; kind: string }[]>`SELECT id, name, color, position, kind FROM pipeline_stages ORDER BY position, id`,

    // Embudo de la cohorte que entró al pipeline en el periodo
    sql<{ lead_id: number; reached: number }[]>`
      WITH entries AS (
        SELECT lead_id, min(created_at) AS entered FROM activities WHERE type = 'cambio_estado' GROUP BY lead_id
      ), cohort AS (
        SELECT l.id, l.stage_id FROM leads l JOIN entries e ON e.lead_id = l.id
        WHERE l.pais = ${pais} AND e.entered >= ${from}::timestamptz AND e.entered < ${to}::timestamptz ${byAssigned}
      ), hist AS (
        SELECT a.lead_id, (a.meta->>'to')::int AS stage_id FROM activities a JOIN cohort c ON c.id = a.lead_id
        WHERE a.type = 'cambio_estado' AND a.meta->>'to' IS NOT NULL
        UNION ALL
        SELECT id, stage_id FROM cohort WHERE stage_id IS NOT NULL
      )
      SELECT h.lead_id, max(CASE WHEN s.kind = 'won' THEN 100000 WHEN s.kind = 'open' THEN s.position ELSE -1 END)::int AS reached
      FROM hist h JOIN pipeline_stages s ON s.id = h.stage_id
      GROUP BY h.lead_id`,

    // Serie semanal: contactos registrados y entradas al pipeline (lunes como inicio de semana)
    sql<{ week: Date; contactos: number; entradas: number }[]>`
      WITH weeks AS (
        SELECT generate_series(date_trunc('week', ${from}::timestamptz), date_trunc('week', ${to}::timestamptz - interval '1 second'), interval '1 week') AS week
      ), c AS (
        SELECT date_trunc('week', a.created_at) AS week, count(*)::int AS n FROM activities a
        JOIN leads l ON l.id = a.lead_id AND l.pais = ${pais}
        WHERE a.type::text = ANY(${CONTACT_TYPES}) AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz ${byUser}
        GROUP BY 1
      ), e AS (
        SELECT date_trunc('week', x.entered) AS week, count(*)::int AS n FROM (
          SELECT a.lead_id, min(a.created_at) AS entered FROM activities a WHERE a.type = 'cambio_estado' GROUP BY a.lead_id
        ) x JOIN leads l ON l.id = x.lead_id AND l.pais = ${pais}
        WHERE x.entered >= ${from}::timestamptz AND x.entered < ${to}::timestamptz ${byAssigned}
        GROUP BY 1
      )
      SELECT w.week, coalesce(c.n, 0) AS contactos, coalesce(e.n, 0) AS entradas
      FROM weeks w LEFT JOIN c ON c.week = w.week LEFT JOIN e ON e.week = w.week
      ORDER BY w.week`,

    // Actividad por vendedor en el periodo
    sql<{ id: number; name: string; avatar_color: string; contactos: number; reuniones: number; asignados: number; ganados: number; valor_ganado: string | null }[]>`
      SELECT u.id, u.name, u.avatar_color,
        (SELECT count(*)::int FROM activities a JOIN leads l ON l.id = a.lead_id AND l.pais = ${pais} WHERE a.user_id = u.id AND a.type::text = ANY(${CONTACT_TYPES}) AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz) AS contactos,
        (SELECT count(*)::int FROM activities a JOIN leads l ON l.id = a.lead_id AND l.pais = ${pais} WHERE a.user_id = u.id AND a.type = 'reunion' AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz) AS reuniones,
        (SELECT count(*)::int FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id AND s.kind = 'open' WHERE l.assigned_to = u.id AND l.pais = ${pais}) AS asignados,
        (SELECT count(DISTINCT a.lead_id)::int FROM activities a JOIN pipeline_stages s ON s.id = (a.meta->>'to')::int AND s.kind = 'won'
           JOIN leads l ON l.id = a.lead_id AND l.pais = ${pais}
           WHERE a.type = 'cambio_estado' AND l.assigned_to = u.id AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz) AS ganados,
        (SELECT sum(l.deal_value) FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id AND s.kind = 'won'
           WHERE l.assigned_to = u.id AND l.pais = ${pais} AND l.stage_changed_at >= ${from}::timestamptz AND l.stage_changed_at < ${to}::timestamptz) AS valor_ganado
      FROM users u WHERE u.active AND u.role <> 'lectura' ${userId == null ? sql`` : sql`AND u.id = ${userId}`}
      ORDER BY contactos DESC, u.name`,

    sql<{ reason: string; n: number }[]>`
      SELECT coalesce(nullif(a.meta->>'reason', ''), 'Sin motivo') AS reason, count(DISTINCT a.lead_id)::int AS n
      FROM activities a JOIN pipeline_stages s ON s.id = (a.meta->>'to')::int AND s.kind = 'lost'
      JOIN leads l ON l.id = a.lead_id AND l.pais = ${pais}
      WHERE a.type = 'cambio_estado' AND a.created_at >= ${from}::timestamptz AND a.created_at < ${to}::timestamptz ${byAssigned}
      GROUP BY 1 ORDER BY 2 DESC`,

    sql<{ valor: string | null; abiertos: number }[]>`
      SELECT sum(l.deal_value) AS valor, count(*)::int AS abiertos
      FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id AND s.kind = 'open'
      WHERE l.pais = ${pais} ${byAssigned}`,
  ]);

  // Embudo: etapas abiertas en orden + "Ganado" (todas las etapas de tipo ganada juntas)
  const openStages = stages.filter((s) => s.kind === "open");
  const funnel = [
    ...openStages.map((s) => ({ id: s.id, name: s.name, count: funnelRows.filter((r) => r.reached >= s.position).length })),
    { id: -1, name: stages.find((s) => s.kind === "won")?.name ?? "Ganado", count: funnelRows.filter((r) => r.reached >= 100000).length },
  ];
  const cohort = funnelRows.length;
  const responded = openStages[1] ? funnel[1]!.count : 0;

  return {
    period: { from, to, prevFrom },
    kpis: {
      totalLeads: base[0]?.total ?? 0,
      conEmail: base[0]?.con_email ?? 0,
      conTelefono: base[0]?.con_telefono ?? 0,
      contactados: current.contactados,
      contactadosPrev: previous.contactados,
      tasaRespuesta: cohort ? responded / cohort : null,
      cohorte: cohort,
      reuniones: current.reuniones,
      reunionesPrev: previous.reuniones,
      ganados: current.ganados,
      ganadosPrev: previous.ganados,
      valorGanado: current.valorGanado,
      valorPipeline: Number(pipeline[0]?.valor ?? 0),
      abiertos: pipeline[0]?.abiertos ?? 0,
    },
    funnel,
    weekly: weekly.map((w) => ({ week: new Date(w.week).toISOString(), contactos: w.contactos, entradas: w.entradas })),
    provinces,
    types,
    macros,
    problems,
    sellers: sellers.map((s) => ({ ...s, valor_ganado: Number(s.valor_ganado ?? 0) })),
    lostReasons,
  };
}
export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;
