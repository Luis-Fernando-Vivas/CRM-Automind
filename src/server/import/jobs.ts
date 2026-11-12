import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sql } from "@/server/db/client";
import { runImport, type ImportProgress } from "./importer";
import { autoDetectMapping, type ColumnMapping } from "./mapping";
import { inspectWorkbook, readCsv, readXlsx } from "./readers";

/**
 * Importaciones lanzadas desde la interfaz: el archivo se guarda en una carpeta temporal,
 * se previsualiza (cabeceras + primeras filas, sin leer el archivo entero) y la importación
 * corre en segundo plano en el proceso del servidor, con el progreso en memoria.
 */

const DIR = path.join(os.tmpdir(), "automind-imports");
const MAX_AGE_MS = 24 * 3600_000;
export const MAX_UPLOAD_BYTES = 60 * 1024 * 1024;

const g = globalThis as unknown as { __imports?: Map<number, { progress: ImportProgress; error?: string; done: boolean }> };
const jobs = (g.__imports ??= new Map());

function fileFor(token: string): string {
  if (!/^[0-9a-f-]{36}\.(xlsx|csv)$/.test(token)) throw new Error("Token de archivo no válido");
  return path.join(DIR, token);
}

async function cleanupOld() {
  try {
    for (const f of await readdir(DIR)) {
      const p = path.join(DIR, f);
      if (Date.now() - (await stat(p)).mtimeMs > MAX_AGE_MS) await rm(p, { force: true });
    }
  } catch {}
}

export interface UploadPreview {
  token: string;
  fileName: string;
  kind: "xlsx" | "csv";
  sheets: { name: string; estimatedRows: number }[];
  previewSheet: string;
  headers: string[];
  sample: Record<string, unknown>[];
  mapping: ColumnMapping;
  savedMappings: { id: number; name: string; mapping: ColumnMapping }[];
}

export async function saveUpload(file: File): Promise<UploadPreview> {
  const ext = file.name.toLowerCase().endsWith(".csv") ? "csv" : file.name.toLowerCase().endsWith(".xlsx") ? "xlsx" : null;
  if (!ext) throw new Error("Formato no admitido: sube un .xlsx o un .csv");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("El archivo supera 60 MB");
  await mkdir(DIR, { recursive: true });
  await cleanupOld();
  const token = `${randomUUID()}.${ext}`;
  const full = fileFor(token);
  await writeFile(full, Buffer.from(await file.arrayBuffer()));

  let sheets: UploadPreview["sheets"] = [];
  let previewSheet = file.name;
  const sample: Record<string, unknown>[] = [];
  try {
    if (ext === "xlsx") {
      sheets = (await inspectWorkbook(full)).sheets;
      // Primera hoja con datos que no sea un resumen
      previewSheet = sheets.find((s) => !/resumen|summary/i.test(s.name) && s.estimatedRows > 0)?.name ?? sheets[0]?.name ?? "";
      for await (const r of readXlsx(full, { onlySheets: [previewSheet] })) {
        sample.push(r.record);
        if (sample.length >= 5) break;
      }
    } else {
      for await (const r of readCsv(full)) {
        sample.push(r.record);
        if (sample.length >= 5) break;
      }
      sheets = [{ name: file.name, estimatedRows: 0 }];
    }
  } catch (e) {
    await rm(full, { force: true });
    throw new Error(`No se pudo leer el archivo: ${(e as Error).message}`);
  }
  if (!sample.length) {
    await rm(full, { force: true });
    throw new Error("El archivo no tiene filas de datos");
  }
  const headers = Object.keys(sample[0]!);
  const mapping = autoDetectMapping(headers);
  mapping.skipSheets = sheets.filter((s) => /resumen|summary/i.test(s.name)).map((s) => s.name);
  const savedMappings = await sql<{ id: number; name: string; mapping: ColumnMapping }[]>`SELECT id, name, mapping FROM import_mappings ORDER BY name`;
  return { token, fileName: file.name, kind: ext, sheets, previewSheet, headers, sample, mapping, savedMappings };
}

/** Arranca la importación y devuelve el id de la ejecución en cuanto existe. */
export function startImport(token: string, fileName: string, mapping: ColumnMapping, userId: number): Promise<number> {
  const file = fileFor(token);
  return new Promise<number>((resolve, reject) => {
    let resolved = false;
    runImport(sql, {
      file,
      fileName,
      mapping,
      userId,
      onProgress: (p) => {
        const job = jobs.get(p.runId) ?? { progress: p, done: false };
        job.progress = p;
        jobs.set(p.runId, job);
        if (!resolved) {
          resolved = true;
          resolve(p.runId);
        }
      },
    })
      .then((report) => {
        const job = jobs.get(report.runId);
        if (job) job.done = true;
      })
      .catch((e: Error) => {
        for (const [, job] of jobs) if (!job.done && job.progress && !job.error) job.error = e.message;
        if (!resolved) reject(e);
      })
      .finally(() => rm(file, { force: true }).catch(() => {}));
  });
}

export async function getRunStatus(id: number) {
  const [run] = await sql<{ id: number; file_name: string; status: string; total_rows: number; inserted: number; updated: number; failed: number; report: unknown; started_at: Date; finished_at: Date | null }[]>`
    SELECT id, file_name, status, total_rows, inserted, updated, failed, report, started_at, finished_at FROM import_runs WHERE id = ${id}`;
  if (!run) return null;
  const live = jobs.get(id);
  return { ...run, progress: live?.progress ?? null, error: live?.error ?? null };
}

export async function saveMapping(name: string, mapping: ColumnMapping) {
  await sql`
    INSERT INTO import_mappings (name, mapping) VALUES (${name}, ${JSON.stringify(mapping)}::text::jsonb)
    ON CONFLICT (name) DO UPDATE SET mapping = EXCLUDED.mapping`;
}
