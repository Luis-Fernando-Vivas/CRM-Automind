import { PassThrough, Readable } from "node:stream";
import ExcelJS from "exceljs";
import { z } from "zod";
import { selectionSchema } from "@/lib/leads/filters";
import { problemLabel } from "@/lib/parsers/problems";
import { handler, requireUser } from "@/server/auth/guard";
import { sql } from "@/server/db/client";
import { ALL } from "@/lib/country";
import { getScope } from "@/server/country";
import { buildWhere } from "@/server/leads/where";

export const runtime = "nodejs";

const schema = z.object({ selection: selectionSchema, format: z.enum(["csv", "xlsx"]) });

const COLUMNS: { key: string; header: string; width?: number }[] = [
  { key: "id", header: "ID", width: 8 },
  { key: "nombre", header: "Nombre", width: 36 },
  { key: "score", header: "Lead score", width: 10 },
  { key: "tipo_lead", header: "Tipo de lead", width: 16 },
  { key: "categoria_label", header: "Categoría", width: 22 },
  { key: "macro_categoria", header: "Macro-categoría", width: 22 },
  { key: "ciudad", header: "Ciudad", width: 18 },
  { key: "provincia", header: "Provincia / depto.", width: 9 },
  { key: "region", header: "Provincia / depto. (nombre)", width: 22 },
  { key: "pais", header: "País", width: 6 },
  { key: "direccion", header: "Dirección", width: 30 },
  { key: "postal", header: "Postal", width: 9 },
  { key: "email", header: "Email", width: 30 },
  { key: "telefono_e164", header: "Teléfono", width: 15 },
  { key: "web", header: "Web", width: 32 },
  { key: "facebook_url", header: "Facebook", width: 32 },
  { key: "instagram_url", header: "Instagram", width: 32 },
  { key: "n_legales", header: "Nº legales", width: 9 },
  { key: "problemas", header: "Problemas", width: 50 },
  { key: "rastreadores", header: "Rastreadores", width: 30 },
  { key: "tiempo_carga", header: "Carga (s)", width: 9 },
  { key: "idioma_web", header: "Idioma", width: 7 },
  { key: "etapa", header: "Etapa", width: 18 },
  { key: "vendedor", header: "Vendedor", width: 18 },
  { key: "last_contact_at", header: "Último contacto", width: 20 },
  { key: "do_not_contact", header: "No contactar", width: 11 },
  { key: "fuente", header: "Fuente", width: 24 },
];

function flatten(r: Record<string, unknown>): Record<string, unknown> {
  return {
    ...r,
    problemas: (r.problemas as string[]).map(problemLabel).join(" | "),
    rastreadores: (r.rastreadores as string[]).join(", "),
    do_not_contact: r.do_not_contact ? "Sí" : "",
    last_contact_at: r.last_contact_at ? new Date(r.last_contact_at as string).toISOString() : "",
  };
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Prefijo contra inyección de fórmulas al abrir el CSV en Excel
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export const POST = handler(async (req: Request) => {
  await requireUser();
  const { selection, format } = schema.parse(await req.json());
  const pais = await getScope();

  const safeWhere =
    selection.mode === "ids"
      ? sql`WHERE l.id = ANY(${selection.ids}::int[])`
      : buildWhere(sql, pais, selection.filter, selection.q, selection.excludeIds.length ? [sql`NOT (l.id = ANY(${selection.excludeIds}::int[]))`] : []);

  const query = sql`
    SELECT l.id, l.nombre, l.score, l.tipo_lead, l.categoria_label, l.macro_categoria, l.ciudad, l.provincia, l.region, l.pais, l.direccion,
           l.postal, l.email, l.telefono_e164, l.web, l.facebook_url, l.instagram_url, l.n_legales, l.problemas,
           l.rastreadores, l.tiempo_carga, l.idioma_web, s.name AS etapa, u.name AS vendedor, l.last_contact_at,
           l.do_not_contact, l.fuente
    FROM leads l LEFT JOIN pipeline_stages s ON s.id = l.stage_id LEFT JOIN users u ON u.id = l.assigned_to
    ${safeWhere}
    ORDER BY l.score DESC, l.id`;

  const stamp = `${(pais === ALL ? "todos" : pais.toLowerCase())}-${new Date().toISOString().slice(0, 10)}`;
  const pass = new PassThrough();

  if (format === "csv") {
    (async () => {
      pass.write("﻿" + COLUMNS.map((c) => csvCell(c.header)).join(",") + "\n");
      for await (const rows of query.cursor(2000)) {
        pass.write(rows.map((r) => COLUMNS.map((c) => csvCell(flatten(r)[c.key])).join(",")).join("\n") + "\n");
      }
      pass.end();
    })().catch((e) => pass.destroy(e));
    return new Response(Readable.toWeb(pass) as ReadableStream, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="leads-${stamp}.csv"` },
    });
  }

  (async () => {
    const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: pass, useStyles: true });
    const ws = wb.addWorksheet("Leads", { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
    ws.getRow(1).font = { bold: true };
    ws.getRow(1).commit();
    for await (const rows of query.cursor(2000)) {
      for (const r of rows) ws.addRow(flatten(r)).commit();
    }
    ws.commit();
    await wb.commit();
  })().catch((e) => pass.destroy(e));

  return new Response(Readable.toWeb(pass) as ReadableStream, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="leads-${stamp}.xlsx"`,
    },
  });
});
