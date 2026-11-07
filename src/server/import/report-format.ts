import type { ImportReport } from "./importer";

const fmt = (n: number | null) => (n == null ? "—" : n.toLocaleString("es-ES"));

export function reportToMarkdown(r: ImportReport): string {
  const out: string[] = [];
  out.push(`# Reporte de importación #${r.runId}`, "");
  out.push(`- Archivo: \`${r.file}\``);
  out.push(`- Duración: ${(r.durationMs / 1000).toFixed(1)} s`);
  out.push(`- Filas leídas: ${fmt(r.totals.rows)} · insertadas: ${fmt(r.totals.inserted)} · actualizadas: ${fmt(r.totals.updated)} · descartadas: ${fmt(r.totals.failed)}`);
  out.push(`- Avisos de limpieza: ${fmt(r.totals.warnings)} · fuentes repetidas en el archivo: ${fmt(r.totals.duplicateFuenteInFile)}`, "");

  out.push(`## Validación contra RESUMEN — ${r.validation.allMatch ? "✅ todo cuadra" : "⚠️ hay diferencias"}`, "");
  out.push("| Provincia | Métrica | RESUMEN | Archivo | BD | Estado | Nota |", "|---|---|---:|---:|---:|:-:|---|");
  for (const l of r.validation.lines) {
    out.push(`| ${l.provincia} | ${l.metric} | ${fmt(l.esperado)} | ${fmt(l.archivo)} | ${fmt(l.baseDatos)} | ${l.ok ? "✅" : "❌"} | ${l.nota ?? ""} |`);
  }
  out.push("");

  out.push("## Avisos por campo", "");
  for (const [k, v] of Object.entries(r.warningsByField).sort((a, b) => b[1] - a[1])) out.push(`- ${k}: ${fmt(v)}`);
  out.push("");

  out.push("## Ciudades", "");
  out.push(`- Con ciudad original: ${fmt(r.cities.original)}`);
  out.push(`- Inferidas por código postal (FSA): ${fmt(r.cities.byPostal)}`);
  out.push(`- Inferidas por coordenadas (celda ~5 km): ${fmt(r.cities.byGeo)}`);
  out.push(`- Inferidas por coordenadas (vecindario ~15 km): ${fmt(r.cities.byGeoWide)}`);
  out.push(`- Sin ciudad (null): ${fmt(r.cities.remaining)}`, "");

  out.push("## Duplicados probables (marcados para revisión, no borrados)", "");
  out.push(`- Grupos: ${fmt(r.duplicates.groups)} · leads afectados: ${fmt(r.duplicates.leads)}`);
  for (const [k, v] of Object.entries(r.duplicates.byReason)) out.push(`  - por ${k}: ${fmt(v)} grupos`);
  out.push(`- Grupos ignorados por ser cadenas/franquicias (> 6 coincidencias): ${fmt(r.duplicates.chainsSkipped)}`, "");

  out.push("## Lead score", "");
  for (const b of r.scoreDistribution) out.push(`- ${b.band}: ${fmt(b.n)}`);
  return out.join("\n");
}
