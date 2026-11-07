import { CheckCircle2, FileSpreadsheet, Terminal, XCircle } from "lucide-react";
import { redirect } from "next/navigation";
import { EmptyState, PageHeader } from "@/components/app/empty-state";
import { ImportWizard } from "@/components/import/import-wizard";
import { getSessionUser } from "@/server/auth/guard";
import { sql } from "@/server/db/client";
import type { ImportReport } from "@/server/import/importer";

export const metadata = { title: "Importar" };
export const dynamic = "force-dynamic";

const fmt = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("es-ES"));

export default async function ImportarPage() {
  const user = await getSessionUser();
  if (user?.role !== "admin") redirect("/leads");

  const runs = await sql<{ id: number; file_name: string; status: string; total_rows: number; inserted: number; updated: number; failed: number; started_at: Date; finished_at: Date | null; report: ImportReport | null }[]>`
    SELECT id, file_name, status, total_rows, inserted, updated, failed, started_at, finished_at, report
    FROM import_runs ORDER BY id DESC LIMIT 20`;
  const latest = runs.find((r) => r.status === "completed" && r.report?.validation);
  const lines = latest?.report?.validation.lines.filter((l) => l.provincia === "TOTAL") ?? [];

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Importar" description="Historial de importaciones y validación contra la hoja RESUMEN" />
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
          <ImportWizard />
          <p className="flex items-center gap-2 px-1 text-[12px] text-fg-subtle">
            <Terminal className="size-3.5" /> También desde la terminal: <code className="font-mono">npm run import -- "ruta\archivo.xlsx"</code>
          </p>

          {latest && (
            <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <div className="flex items-center gap-2">
                {latest.report!.validation.allMatch ? <CheckCircle2 className="size-4 text-success" /> : <XCircle className="size-4 text-danger" />}
                <h2 className="text-[15px] font-medium">Última validación <span className="font-mono text-fg-subtle">#{latest.id}</span></h2>
                <span className="text-[12px] text-fg-subtle">{latest.file_name}</span>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-left text-[12px] text-fg-subtle">
                      <th className="py-2 font-medium">Métrica</th>
                      <th className="py-2 text-right font-medium">RESUMEN</th>
                      <th className="py-2 text-right font-medium">Archivo</th>
                      <th className="py-2 text-right font-medium">Base de datos</th>
                      <th className="py-2 pl-4 font-medium">Nota</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => (
                      <tr key={l.metric} className="border-b border-border last:border-0">
                        <td className="py-2">
                          <span className="inline-flex items-center gap-1.5">
                            {l.ok ? <CheckCircle2 className="size-3.5 text-success" /> : <XCircle className="size-3.5 text-danger" />}
                            {l.metric}
                          </span>
                        </td>
                        <td className="tabular py-2 text-right">{fmt(l.esperado)}</td>
                        <td className="tabular py-2 text-right">{fmt(l.archivo)}</td>
                        <td className="tabular py-2 text-right font-medium">{fmt(l.baseDatos)}</td>
                        <td className="py-2 pl-4 text-[12px] text-fg-muted">{l.nota}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-[12px] md:grid-cols-4">
                {[
                  ["Ciudades inferidas", fmt((latest.report!.cities.byPostal ?? 0) + (latest.report!.cities.byGeo ?? 0) + (latest.report!.cities.byGeoWide ?? 0))],
                  ["Sin ciudad", fmt(latest.report!.cities.remaining)],
                  ["Grupos de duplicados", fmt(latest.report!.duplicates.groups)],
                  ["Avisos de limpieza", fmt(latest.report!.totals.warnings)],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-surface-2 p-3">
                    <div className="text-fg-subtle">{k}</div>
                    <div className="tabular mt-1 font-mono text-[20px]">{v}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-border bg-surface shadow-sm">
            <h2 className="border-b border-border px-6 py-4 text-[15px] font-medium">Historial</h2>
            {runs.length === 0 ? (
              <EmptyState icon={<FileSpreadsheet />} title="Aún no hay importaciones" description="Ejecuta npm run db:seed para importar el Excel inicial." />
            ) : (
              <ul className="divide-y divide-border">
                {runs.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-[13px]">
                    <span className="font-mono text-[12px] text-fg-subtle">#{r.id}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{r.file_name}</span>
                    <span className={r.status === "completed" ? "text-success" : r.status === "failed" ? "text-danger" : "text-warning"}>
                      {r.status === "completed" ? "Completada" : r.status === "failed" ? "Fallida" : "En curso"}
                    </span>
                    <span className="tabular text-fg-muted">{fmt(r.inserted)} nuevas · {fmt(r.updated)} actualizadas · {fmt(r.failed)} errores</span>
                    <span className="text-[12px] text-fg-subtle">{r.started_at.toLocaleString("es-ES")}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
