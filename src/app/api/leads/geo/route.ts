import { NextResponse } from "next/server";
import { z } from "zod";
import { filterSchema } from "@/lib/leads/filters";
import { handler, requireUser } from "@/server/auth/guard";
import { sql } from "@/server/db/client";
import { getScope } from "@/server/country";
import { buildWhere } from "@/server/leads/where";

/**
 * Puntos para el mapa con los mismos filtros que el explorador de Leads.
 * Zoom < 14: clústeres agregados en el servidor por celdas de rejilla (nunca se envían 141k puntos).
 * Zoom >= 14: puntos individuales dentro del encuadre (máx. 3000).
 */
const schema = z.object({
  filter: filterSchema.default({ conjunction: "and", conditions: [] }),
  q: z.string().max(200).default(""),
  bbox: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90), z.number().min(-180).max(180), z.number().min(-90).max(90)]),
  zoom: z.number().min(0).max(24),
});

const POINT_ZOOM = 14;

export const POST = handler(async (req: Request) => {
  await requireUser();
  const { filter, q, bbox, zoom } = schema.parse(await req.json());
  const [w, s, e, n] = bbox;
  // Margen de media pantalla para que al desplazar no aparezcan huecos
  const padX = (e - w) * 0.5;
  const padY = (n - s) * 0.5;
  const inBox = sql`l.lat BETWEEN ${s - padY} AND ${n + padY} AND l.lon BETWEEN ${w - padX} AND ${e + padX}`;
  const where = buildWhere(sql, await getScope(), filter, q, [sql`l.lat IS NOT NULL`, inBox]);
  const started = performance.now();

  const points = async () => {
    // El total viene en la misma consulta (ventana) para no pagar otra ida y vuelta
    const rows = await sql<{ id: number; lat: number; lon: number; score: number; nombre: string; total: number }[]>`
      SELECT l.id, l.lat, l.lon, l.score, l.nombre, count(*) OVER ()::int AS total
      FROM leads l ${where} ORDER BY l.score DESC LIMIT 3000`;
    return NextResponse.json({
      mode: "points",
      total: rows[0]?.total ?? 0,
      ms: Math.round(performance.now() - started),
      // Tuplas compactas: [id, lon, lat, score, nombre]
      points: rows.map((r) => [r.id, +r.lon.toFixed(5), +r.lat.toFixed(5), r.score, r.nombre]),
    });
  };
  if (zoom >= POINT_ZOOM) return points();

  // Celda ~ 1/16 del ancho de pantalla a ese zoom
  const cell = 360 / 2 ** zoom / 4;
  const rows = await sql<{ lat: number; lon: number; count: number; max_score: number; id: number | null }[]>`
    SELECT avg(l.lat)::float AS lat, avg(l.lon)::float AS lon, count(*)::int AS count, max(l.score)::int AS max_score,
           CASE WHEN count(*) = 1 THEN min(l.id) END AS id
    FROM leads l ${where}
    GROUP BY floor(l.lat / ${cell}), floor(l.lon / ${cell})`;
  const total = rows.reduce((n, r) => n + r.count, 0);
  // Pocos resultados: mejor puntos individuales que clústeres
  if (total <= 600) return points();
  return NextResponse.json({
    mode: "clusters",
    total,
    ms: Math.round(performance.now() - started),
    // Tuplas compactas: [lon, lat, count, maxScore, id|null]
    clusters: rows.map((r) => [+r.lon.toFixed(4), +r.lat.toFixed(4), r.count, r.max_score, r.id]),
  });
});
