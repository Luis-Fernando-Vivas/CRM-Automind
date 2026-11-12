/**
 * Importa un Excel/CSV de leads.
 *   npm run import -- "<ruta al archivo>" [--batch 1000]
 */
import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import cliProgress from "cli-progress";
import postgres from "postgres";
import { runImport } from "../src/server/import/importer";
import { reportToMarkdown } from "../src/server/import/report-format";

const PHASE_LABEL: Record<string, string> = {
  reading: "Leyendo filas",
  cities: "Infiriendo ciudades",
  duplicates: "Detectando duplicados",
  scores: "Calculando lead score",
  report: "Validando contra RESUMEN",
  done: "Completado",
};

export async function importFile(file: string, batchSize = 1000) {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL no definida");
  // Una sola conexión para que el SET aplique a todo: Supabase corta las sentencias largas
  // (statement_timeout) y los post-procesos recorren la tabla entera.
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql`SET statement_timeout = 0`;

  const bar = new cliProgress.SingleBar(
    { format: " {phase} |{bar}| {percentage}% · {value}/{total} filas · {inserted} nuevas · {updated} act. · {failed} err. · {warnings} avisos", hideCursor: true },
    cliProgress.Presets.shades_classic,
  );
  let started = false;
  try {
    const report = await runImport(sql, {
      file,
      batchSize,
      onProgress: (p) => {
        const payload = { ...p, phase: PHASE_LABEL[p.phase] ?? p.phase };
        if (!started) {
          bar.start(Math.max(p.total, 1), 0, payload);
          started = true;
        }
        if (p.processed > p.total) bar.setTotal(p.processed);
        bar.update(p.processed, payload);
      },
    });
    bar.stop();

    const md = reportToMarkdown(report);
    const dir = path.resolve("import-reports");
    await mkdir(dir, { recursive: true });
    const base = path.join(dir, `import-${report.runId}`);
    await writeFile(`${base}.md`, md, "utf8");
    await writeFile(`${base}.json`, JSON.stringify(report, null, 2), "utf8");

    console.log("\n" + md);
    console.log(`\nReporte guardado en ${base}.md (.json)`);
    return report;
  } finally {
    if (started) bar.stop();
    await sql.end();
  }
}

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--")) ?? process.env.SEED_XLSX_PATH;
  const bi = args.indexOf("--batch");
  const batch = bi >= 0 ? Number(args[bi + 1]) : 1000;
  if (!file) {
    console.error('Uso: npm run import -- "<ruta al .xlsx o .csv>"');
    process.exit(1);
  }
  importFile(file, batch).catch((e) => {
    console.error("\n✖ Importación fallida:", e);
    process.exit(1);
  });
}
