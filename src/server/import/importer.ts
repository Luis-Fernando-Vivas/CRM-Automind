/**
 * Importador idempotente de leads (Excel / CSV).
 *
 *  - Streaming + lotes: memoria constante independientemente del tamaño del archivo.
 *  - Upsert por `fuente` (ON CONFLICT): re-ejecutable sin duplicar; nunca toca campos del CRM
 *    (etapa, vendedor, notas, consentimiento…).
 *  - Log de errores por fila en `import_errors` (error = fila descartada, warning = campo no normalizable).
 *  - Post-procesos: inferencia de ciudad, detección de duplicados y lead score.
 *  - Reporte final comparado contra la hoja RESUMEN cuando existe.
 */
import type postgres from "postgres";
import { applyMapping, autoDetectMapping, type ColumnMapping, KNOWN_REGION_NAMES } from "./mapping";
import { detectDuplicates, type DuplicateSummary, inferCities, recomputeScores, refreshLeadStats } from "./postprocess";
import { inspectWorkbook, readSource, readSummary, type SummaryRow } from "./readers";
import { LEAD_ROW_COLUMNS, type LeadRow, type RowIssue, transformRow } from "./transform";

export type ImportPhase = "reading" | "cities" | "duplicates" | "scores" | "report" | "done";

export interface ImportProgress {
  runId: number;
  phase: ImportPhase;
  processed: number;
  total: number;
  sheet?: string;
  inserted: number;
  updated: number;
  failed: number;
  warnings: number;
}

export interface ImportOptions {
  file: string;
  /** Nombre a mostrar (por defecto, el nombre del archivo). */
  fileName?: string;
  mapping?: ColumnMapping;
  batchSize?: number;
  userId?: number | null;
  onProgress?: (p: ImportProgress) => void;
}

interface Counters {
  rows: number;
  fallo_privacidad: number;
  web_caida: number;
  solo_red_social: number;
  sin_web: number;
  conEmailRaw: number;
  conTelefonoRaw: number;
}

const emptyCounters = (): Counters => ({
  rows: 0, fallo_privacidad: 0, web_caida: 0, solo_red_social: 0, sin_web: 0, conEmailRaw: 0, conTelefonoRaw: 0,
});

export interface ValidationLine {
  provincia: string;
  metric: string;
  esperado: number | null;
  archivo: number;
  baseDatos: number;
  ok: boolean;
  nota?: string;
}

export interface ImportReport {
  runId: number;
  file: string;
  durationMs: number;
  totals: { rows: number; inserted: number; updated: number; failed: number; warnings: number; duplicateFuenteInFile: number };
  warningsByField: Record<string, number>;
  validation: { hasSummary: boolean; allMatch: boolean; lines: ValidationLine[] };
  cities: Awaited<ReturnType<typeof inferCities>> & { original: number };
  duplicates: DuplicateSummary;
  scoresUpdated: number;
  scoreDistribution: { band: string; n: number }[];
}

const UPDATE_SET = LEAD_ROW_COLUMNS.filter((c) => c !== "fuente")
  // Lo corregido a mano en la ficha prevalece sobre el archivo
  .map((c) => `${c} = CASE WHEN '${c}' = ANY(leads.manual_fields) THEN leads.${c} ELSE EXCLUDED.${c} END`)
  .concat(["import_run_id = EXCLUDED.import_run_id", "imported_at = now()"])
  .join(", ");

export async function runImport(sql: postgres.Sql, opts: ImportOptions): Promise<ImportReport> {
  const started = Date.now();
  const fileName = opts.fileName ?? opts.file.split(/[\\/]/).pop() ?? opts.file;
  const batchSize = opts.batchSize ?? 1000;
  const isXlsx = /\.xlsx$/i.test(opts.file);

  const [run] = await sql<{ id: number }[]>`
    INSERT INTO import_runs (file_name, started_by, mapping)
    VALUES (${fileName}, ${opts.userId ?? null}, ${opts.mapping ? JSON.stringify(opts.mapping) : null}::text::jsonb)
    RETURNING id`;
  if (!run) throw new Error("No se pudo crear el registro de importación");
  const runId = run.id;

  const progress: ImportProgress = { runId, phase: "reading", processed: 0, total: 0, inserted: 0, updated: 0, failed: 0, warnings: 0 };
  const emit = () => opts.onProgress?.({ ...progress });

  try {
    let summary: SummaryRow[] | null = null;
    let skipSheets = opts.mapping?.skipSheets ?? ["RESUMEN"];
    if (isXlsx) {
      const info = await inspectWorkbook(opts.file);
      const skip = new Set(skipSheets.map((s) => s.toLowerCase()));
      progress.total = info.sheets.filter((s) => !skip.has(s.name.toLowerCase())).reduce((a, s) => a + s.estimatedRows, 0);
      if (info.sheets.some((s) => s.name.toUpperCase() === "RESUMEN")) summary = await readSummary(opts.file);
    }
    emit();

    let mapping = opts.mapping ?? null;
    const fileStats = new Map<string, Counters>();
    const warningsByField: Record<string, number> = {};
    const seenFuente = new Set<string>();
    let duplicateFuenteInFile = 0;

    let batch = new Map<string, LeadRow>();
    let errorBuffer: { run_id: number; level: string; sheet: string; row_number: number; field: string | null; message: string; raw: unknown }[] = [];

    const flushErrors = async () => {
      if (!errorBuffer.length) return;
      const rows = errorBuffer;
      errorBuffer = [];
      for (let i = 0; i < rows.length; i += 2000) {
        const chunk = rows.slice(i, i + 2000).map((e) => ({ ...e, raw: e.raw == null ? null : JSON.stringify(e.raw) }));
        await sql`INSERT INTO import_errors ${sql(chunk, "run_id", "level", "sheet", "row_number", "field", "message", "raw")}`;
      }
    };

    const flushBatch = async () => {
      if (!batch.size) return;
      const rows = [...batch.values()].map((r) => ({ ...r, import_run_id: runId }));
      batch = new Map();
      const cols = [...LEAD_ROW_COLUMNS, "import_run_id"].join(", ");
      const res = await sql.unsafe<{ inserted: boolean }[]>(
        `INSERT INTO leads (${cols})
         SELECT ${cols} FROM json_populate_recordset(NULL::leads, $1::text::json)
         ON CONFLICT (fuente) DO UPDATE SET ${UPDATE_SET}
         RETURNING (xmax = 0) AS inserted`,
        [JSON.stringify(rows)],
      );
      for (const r of res) r.inserted ? progress.inserted++ : progress.updated++;
    };

    for await (const src of readSource(opts.file, { skipSheets })) {
      if (!mapping) {
        mapping = autoDetectMapping(Object.keys(src.record));
        skipSheets = mapping.skipSheets;
      }
      progress.processed++;
      progress.sheet = src.sheet;

      const canonical = applyMapping(src.record, mapping);
      const result = transformRow(canonical);
      const logIssue = (i: RowIssue) => {
        if (i.level === "warning") {
          progress.warnings++;
          const k = i.field ?? "general";
          warningsByField[k] = (warningsByField[k] ?? 0) + 1;
        }
        errorBuffer.push({
          run_id: runId, level: i.level, sheet: src.sheet, row_number: src.rowNumber, field: i.field, message: i.message,
          raw: i.level === "error" ? src.record : i.field ? { [i.field]: canonical[i.field] ?? null } : null,
        });
      };
      result.issues.forEach(logIssue);

      if (!result.ok) {
        progress.failed++;
      } else {
        const row = result.row;
        const regionKey = row.region;
        const c = fileStats.get(regionKey) ?? emptyCounters();
        c.rows++;
        c[row.tipo_lead]++;
        if (canonical.email != null && String(canonical.email).trim()) c.conEmailRaw++;
        if (canonical.telefono != null && String(canonical.telefono).trim()) c.conTelefonoRaw++;
        fileStats.set(regionKey, c);

        if (seenFuente.has(row.fuente)) {
          duplicateFuenteInFile++;
          logIssue({ level: "warning", field: "fuente", message: `ID de fuente repetido en el archivo (${row.fuente}); prevalece la última aparición` });
        }
        seenFuente.add(row.fuente);
        batch.set(row.fuente, row);
      }

      if (batch.size >= batchSize) {
        await flushBatch();
        emit();
      }
      if (errorBuffer.length >= 2000) await flushErrors();
    }
    await flushBatch();
    await flushErrors();
    emit();

    // --- Post-procesos --------------------------------------------------------
    progress.phase = "cities";
    emit();
    const cityResult = await inferCities(sql);
    const [orig] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM leads WHERE ciudad_origen = 'original'`;

    progress.phase = "duplicates";
    emit();
    const duplicates = await detectDuplicates(sql);

    progress.phase = "scores";
    emit();
    const scoresUpdated = await recomputeScores(sql, { runId });
    // Opciones de filtros y totales del dashboard (la app los lee precalculados)
    await refreshLeadStats(sql);

    // --- Validación -------------------------------------------------------------
    progress.phase = "report";
    emit();
    const dbStats = await sql<
      { region: string; rows: number; fallo_privacidad: number; web_caida: number; solo_red_social: number; sin_web: number; con_email: number; con_telefono: number; con_telefono_raw: number; con_email_raw: number }[]
    >`
      SELECT region,
             count(*)::int AS rows,
             count(*) FILTER (WHERE tipo_lead = 'fallo_privacidad')::int AS fallo_privacidad,
             count(*) FILTER (WHERE tipo_lead = 'web_caida')::int AS web_caida,
             count(*) FILTER (WHERE tipo_lead = 'solo_red_social')::int AS solo_red_social,
             count(*) FILTER (WHERE tipo_lead = 'sin_web')::int AS sin_web,
             count(*) FILTER (WHERE has_email)::int AS con_email,
             count(*) FILTER (WHERE has_phone)::int AS con_telefono,
             count(*) FILTER (WHERE telefono_raw IS NOT NULL)::int AS con_telefono_raw,
             count(*) FILTER (WHERE email IS NOT NULL OR otros_emails <> '{}')::int AS con_email_raw
      FROM leads WHERE import_run_id = ${runId}
      GROUP BY region`;
    const dbByRegion = new Map(dbStats.map((r) => [r.region, r]));

    const lines: ValidationLine[] = [];
    const metricDefs: { key: keyof SummaryRow; label: string; file: (c: Counters) => number; db: (d: (typeof dbStats)[number]) => number; nota?: string }[] = [
      { key: "leads", label: "Leads", file: (c) => c.rows, db: (d) => d.rows },
      { key: "falloPrivacidad", label: "Fallo privacidad", file: (c) => c.fallo_privacidad, db: (d) => d.fallo_privacidad },
      { key: "webCaida", label: "Web caída", file: (c) => c.web_caida, db: (d) => d.web_caida },
      { key: "soloRedSocial", label: "Solo red social", file: (c) => c.solo_red_social, db: (d) => d.solo_red_social },
      { key: "sinWeb", label: "Sin web (OSM)", file: (c) => c.sin_web, db: (d) => d.sin_web },
      { key: "conEmail", label: "Con email", file: (c) => c.conEmailRaw, db: (d) => d.con_email, nota: "BD = emails válidos tras limpieza" },
      { key: "conTelefono", label: "Con teléfono", file: (c) => c.conTelefonoRaw, db: (d) => d.con_telefono, nota: "BD = teléfonos normalizados a E.164" },
    ];

    const regions = summary
      ? summary.filter((s) => s.provincia.toUpperCase() !== "TOTAL").map((s) => s.provincia)
      : [...fileStats.keys()].sort();
    for (const region of regions) {
      const exp = summary?.find((s) => s.provincia === region) ?? null;
      const f = fileStats.get(region) ?? emptyCounters();
      const d = dbByRegion.get(region);
      for (const m of metricDefs) {
        const esperado = exp ? (exp[m.key] as number) : null;
        const archivo = m.file(f);
        const baseDatos = d ? m.db(d) : 0;
        // La correspondencia exacta se exige entre RESUMEN y el archivo; la BD puede ser menor
        // en email/teléfono por la limpieza (se documenta la diferencia).
        const cleaningMetric = m.key === "conEmail" || m.key === "conTelefono";
        const ok = (esperado == null || esperado === archivo) && (cleaningMetric ? baseDatos <= archivo : baseDatos === archivo);
        const diff = archivo - baseDatos;
        lines.push({
          provincia: region,
          metric: m.label,
          esperado,
          archivo,
          baseDatos,
          ok,
          nota: cleaningMetric && diff > 0 ? `${diff} descartados en limpieza (ver log)` : !KNOWN_REGION_NAMES.has(region) ? "Región no estándar" : undefined,
        });
      }
    }
    // Totales
    if (summary) {
      const total = summary.find((s) => s.provincia.toUpperCase() === "TOTAL");
      if (total) {
        const sum = (metric: string, k: "archivo" | "baseDatos") => lines.filter((l) => l.metric === metric).reduce((a, l) => a + l[k], 0);
        for (const m of metricDefs) {
          const archivo = sum(m.label, "archivo");
          const baseDatos = sum(m.label, "baseDatos");
          const cleaningMetric = m.key === "conEmail" || m.key === "conTelefono";
          lines.push({
            provincia: "TOTAL", metric: m.label, esperado: total[m.key] as number, archivo, baseDatos,
            ok: total[m.key] === archivo && (cleaningMetric ? baseDatos <= archivo : baseDatos === archivo),
            nota: cleaningMetric && archivo > baseDatos ? `${archivo - baseDatos} descartados en limpieza` : undefined,
          });
        }
      }
    }

    const scoreDistribution = await sql<{ band: string; n: number }[]>`
      SELECT CASE WHEN score >= 70 THEN 'hot (70-100)' WHEN score >= 45 THEN 'warm (45-69)'
                  WHEN score >= 25 THEN 'mild (25-44)' ELSE 'cold (0-24)' END AS band,
             count(*)::int AS n
      FROM leads WHERE import_run_id = ${runId} GROUP BY 1 ORDER BY min(score) DESC`;

    const report: ImportReport = {
      runId,
      file: fileName,
      durationMs: Date.now() - started,
      totals: {
        rows: progress.processed, inserted: progress.inserted, updated: progress.updated,
        failed: progress.failed, warnings: progress.warnings, duplicateFuenteInFile,
      },
      warningsByField,
      validation: { hasSummary: !!summary, allMatch: lines.every((l) => l.ok), lines },
      cities: { ...cityResult, original: orig?.n ?? 0 },
      duplicates,
      scoresUpdated,
      scoreDistribution,
    };

    await sql`
      UPDATE import_runs SET status = 'completed', finished_at = now(), total_rows = ${progress.processed},
        inserted = ${progress.inserted}, updated = ${progress.updated}, failed = ${progress.failed},
        mapping = ${JSON.stringify(mapping)}::text::jsonb, report = ${JSON.stringify(report)}::text::jsonb
      WHERE id = ${runId}`;
    await sql`ANALYZE leads`;

    progress.phase = "done";
    emit();
    return report;
  } catch (err) {
    await sql`
      UPDATE import_runs SET status = 'failed', finished_at = now(),
        report = ${JSON.stringify({ error: err instanceof Error ? err.message : String(err) })}::text::jsonb
      WHERE id = ${runId}`;
    throw err;
  }
}
