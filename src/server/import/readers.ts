/**
 * Lectores en streaming para .xlsx y .csv. Nunca cargan todas las filas en memoria:
 * producen registros uno a uno ({ sheet, rowNumber, record }).
 */
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import Papa from "papaparse";

export interface SourceRow {
  sheet: string;
  /** Número de fila en el archivo (1 = cabecera), útil para el log de errores. */
  rowNumber: number;
  record: Record<string, unknown>;
}

export interface SheetInfo {
  name: string;
  /** Filas de datos estimadas (sin cabecera) según la dimensión declarada en la hoja. */
  estimatedRows: number;
}

export interface SummaryRow {
  provincia: string;
  leads: number;
  falloPrivacidad: number;
  webCaida: number;
  soloRedSocial: number;
  sinWeb: number;
  conEmail: number;
  conTelefono: number;
}

function cellValue(v: ExcelJS.CellValue | undefined): unknown {
  if (v == null) return null;
  if (typeof v === "object") {
    if (v instanceof Date) return v;
    if ("text" in v && typeof v.text === "string") return v.text; // hyperlink
    if ("result" in v) return (v as { result?: unknown }).result ?? null; // fórmula
    if ("richText" in v && Array.isArray(v.richText)) return v.richText.map((r) => r.text).join("");
    if ("error" in v) return null;
  }
  return v;
}

/** Lee nombres de hoja y dimensiones desde workbook.xml (el lector en streaming no expone los nombres). */
export async function inspectWorkbook(file: string): Promise<{ sheets: SheetInfo[]; sheetNameByFile: Map<string, string> }> {
  const zip = await JSZip.loadAsync(await readFile(file));
  const wbXml = (await zip.file("xl/workbook.xml")?.async("string")) ?? "";
  const relsXml = (await zip.file("xl/_rels/workbook.xml.rels")?.async("string")) ?? "";

  const targetById = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const tag = m[0];
    const id = tag.match(/\bId="([^"]+)"/)?.[1];
    const target = tag.match(/\bTarget="([^"]+)"/)?.[1];
    if (id && target) targetById.set(id, target.replace(/^\/?(xl\/)?/, "xl/"));
  }

  const sheets: SheetInfo[] = [];
  const sheetNameByFile = new Map<string, string>();
  for (const m of wbXml.matchAll(/<sheet\b[^>]*\/>/g)) {
    const tag = m[0];
    const name = decodeXml(tag.match(/\bname="([^"]+)"/)?.[1] ?? "");
    const rid = tag.match(/\br:id="([^"]+)"/)?.[1] ?? "";
    const target = targetById.get(rid);
    let estimatedRows = 0;
    if (target) {
      sheetNameByFile.set(path.posix.basename(target, ".xml"), name);
      const f = zip.file(target);
      if (f) {
        // Solo necesitamos la cabecera del XML para la etiqueta <dimension>
        const head = await readHead(f, 4096);
        const ref = head.match(/<dimension ref="[A-Z]+\d+:[A-Z]+(\d+)"/)?.[1];
        estimatedRows = ref ? Math.max(0, Number(ref) - 1) : 0;
      }
    }
    sheets.push({ name, estimatedRows });
  }
  return { sheets, sheetNameByFile };
}

async function readHead(f: JSZip.JSZipObject, bytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = "";
    const stream = f.nodeStream("nodebuffer");
    stream.on("data", (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      if (buf.length >= bytes) {
        (stream as unknown as { pause: () => void }).pause();
        resolve(buf);
      }
    });
    stream.on("end", () => resolve(buf));
    stream.on("error", reject);
  });
}

function decodeXml(s: string): string {
  return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

/** Recorre todas las hojas de un .xlsx produciendo registros con cabecera de la fila 1. */
export async function* readXlsx(
  file: string,
  opts: { skipSheets?: string[]; onlySheets?: string[] } = {},
): AsyncGenerator<SourceRow> {
  const { sheetNameByFile } = await inspectWorkbook(file);
  const skip = new Set((opts.skipSheets ?? []).map((s) => s.toLowerCase()));
  const only = opts.onlySheets ? new Set(opts.onlySheets.map((s) => s.toLowerCase())) : null;

  const reader = new ExcelJS.stream.xlsx.WorkbookReader(file, {
    sharedStrings: "cache",
    worksheets: "emit",
    hyperlinks: "ignore",
    styles: "ignore",
    entries: "emit",
  });

  for await (const ws of reader) {
    const w = ws as unknown as { id: number; name?: string } & AsyncIterable<ExcelJS.Row>;
    const name = sheetNameByFile.get(`sheet${w.id}`) ?? w.name ?? `Hoja ${w.id}`;
    const ignore = skip.has(name.toLowerCase()) || (only !== null && !only.has(name.toLowerCase()));

    let headers: string[] | null = null;
    for await (const row of w) {
      if (ignore) continue; // hay que consumir el stream igualmente
      const values = (row.values as ExcelJS.CellValue[]).slice(1).map(cellValue);
      if (!headers) {
        headers = values.map((v, i) => (v == null ? `col_${i + 1}` : String(v).trim()));
        continue;
      }
      if (values.every((v) => v == null || v === "")) continue;
      const record: Record<string, unknown> = {};
      headers.forEach((h, i) => (record[h] = values[i] ?? null));
      yield { sheet: name, rowNumber: row.number, record };
    }
  }
}

/** Lee la hoja RESUMEN (si existe) para validar la importación. */
export async function readSummary(file: string, sheetName = "RESUMEN"): Promise<SummaryRow[] | null> {
  const rows: SummaryRow[] = [];
  let found = false;
  for await (const r of readXlsx(file, { onlySheets: [sheetName] })) {
    found = true;
    const g = (k: string) => Number(r.record[k] ?? 0) || 0;
    rows.push({
      // Canadá: "Provincia"; Colombia: "Departamento"
      provincia: String(r.record["Provincia"] ?? r.record["Departamento"] ?? "").trim(),
      leads: g("Leads"),
      falloPrivacidad: g("Fallo privacidad"),
      webCaida: g("Web caida"),
      soloRedSocial: g("Solo red social"),
      sinWeb: g("Sin web (OSM)"),
      conEmail: g("Con email"),
      conTelefono: g("Con telefono"),
    });
  }
  return found ? rows : null;
}

export async function readCsvHeaders(file: string): Promise<string[]> {
  for await (const r of readCsv(file)) return Object.keys(r.record);
  return [];
}

export async function* readCsv(file: string): AsyncGenerator<SourceRow> {
  const sheet = path.basename(file);
  const stream = createReadStream(file, { encoding: "utf8" });
  const parser = stream.pipe(Papa.parse(Papa.NODE_STREAM_INPUT, { header: true, skipEmptyLines: true, dynamicTyping: false }));
  let n = 1;
  for await (const record of parser as AsyncIterable<Record<string, unknown>>) {
    n++;
    yield { sheet, rowNumber: n, record };
  }
}

export async function readXlsxHeaders(file: string): Promise<{ sheet: string; headers: string[] }[]> {
  const out: { sheet: string; headers: string[] }[] = [];
  const seen = new Set<string>();
  for await (const r of readXlsx(file)) {
    if (seen.has(r.sheet)) continue;
    seen.add(r.sheet);
    out.push({ sheet: r.sheet, headers: Object.keys(r.record) });
  }
  return out;
}

export function readSource(file: string, opts: { skipSheets?: string[] } = {}): AsyncGenerator<SourceRow> {
  return /\.csv$/i.test(file) ? readCsv(file) : readXlsx(file, opts);
}
