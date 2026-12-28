"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, UploadCloud, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/primitives";
import { useCountry } from "@/components/app/country-context";
import { ALL, COUNTRIES, COUNTRY_META, hasRegionCatalog } from "@/lib/country";
import { api, cn, nf } from "@/lib/utils";
import { CANONICAL_FIELDS, CO_DEPARTMENTS, type CanonicalField, type ColumnMapping, FIELD_LABELS, isRegionMissing, PROVINCES } from "@/server/import/mapping";
import type { ImportReport } from "@/server/import/importer";
import type { UploadPreview } from "@/server/import/jobs";

const REQUIRED: CanonicalField[] = ["nombre"];
/** Campos que admiten un valor fijo si el archivo no los trae. */
const CONSTANT_FIELDS: Partial<Record<CanonicalField, { label: string; options?: { value: string; label: string }[] }>> = {
  pais: { label: "País fijo", options: COUNTRIES.map((c) => ({ value: c, label: COUNTRY_META[c].name })) },
  provincia: {
    label: "Provincia o departamento fijo",
    options: [
      ...Object.entries(PROVINCES).map(([value, label]) => ({ value, label: `Canadá · ${label} (${value})` })),
      ...Object.entries(CO_DEPARTMENTS).map(([code, label]) => ({ value: `CO-${code}`, label: `Colombia · ${label} (${code})` })),
    ],
  },
  tipo_lead: {
    label: "Tipo fijo",
    options: [
      { value: "fallo_privacidad", label: "Fallo de privacidad" },
      { value: "web_caida", label: "Web caída" },
      { value: "solo_red_social", label: "Solo red social" },
      { value: "sin_web", label: "Sin web" },
    ],
  },
  idioma_web: { label: "Idioma fijo", options: [{ value: "en", label: "Inglés" }, { value: "fr", label: "Francés" }] },
};

const PHASES: Record<string, string> = {
  reading: "Leyendo y normalizando filas",
  cities: "Infiriendo ciudades",
  duplicates: "Detectando duplicados",
  scores: "Calculando lead score",
  report: "Validando",
  done: "Completada",
};

interface RunStatus {
  id: number;
  status: "running" | "completed" | "failed";
  file_name: string;
  progress: { phase: string; processed: number; total: number; inserted: number; updated: number; failed: number; warnings: number } | null;
  error: string | null;
  report: (ImportReport & { error?: string }) | null;
  errors: { level: string; sheet: string | null; row_number: number | null; field: string | null; message: string }[];
}

const NONE = "";

export function ImportWizard() {
  const router = useRouter();
  const { pais } = useCountry();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<UploadPreview | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [saveAs, setSaveAs] = useState("");
  const [starting, setStarting] = useState(false);
  const [runId, setRunId] = useState<number | null>(null);

  const run = useQuery({
    queryKey: ["import-run", runId],
    enabled: runId != null,
    queryFn: () => api<RunStatus>(`/api/import/runs/${runId}`),
    refetchInterval: (q) => (q.state.data && q.state.data.status !== "running" ? false : 700),
  });
  const finished = run.data && run.data.status !== "running";
  // La importación puede traer países nuevos al selector
  useEffect(() => {
    if (finished) qc.invalidateQueries({ queryKey: ["countries"] });
  }, [finished, qc]);

  const upload = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/import/upload", { method: "POST", body: fd });
      const body = (await res.json()) as UploadPreview & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "No se pudo subir el archivo");
      setPreview(body);
      // Canadá y Colombia se deducen de la provincia; los demás países hay que fijarlos
      const fixCountry = !body.mapping.columns.pais && !body.mapping.constants.pais && pais !== ALL && !hasRegionCatalog(pais);
      setMapping(fixCountry ? { ...body.mapping, constants: { ...body.mapping.constants, pais } } : body.mapping);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const start = async () => {
    if (!preview || !mapping) return;
    setStarting(true);
    try {
      const r = await api<{ runId: number }>("/api/import/start", { method: "POST", json: { token: preview.token, fileName: preview.fileName, mapping, saveAs: saveAs.trim() || undefined } });
      setRunId(r.runId);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setStarting(false);
    }
  };

  const reset = () => {
    setPreview(null);
    setMapping(null);
    setRunId(null);
    setSaveAs("");
    router.refresh();
  };

  // ---------------- Paso 3: progreso y resultado ----------------
  if (runId != null) {
    const s = run.data;
    const p = s?.progress;
    const pct = p && p.total ? Math.min(100, (p.processed / p.total) * 100) : 0;
    const rep = s?.report && !s.report.error ? s.report : null;
    return (
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm" aria-live="polite">
        <div className="flex items-center gap-2">
          {!finished ? <Loader2 className="size-4 animate-spin text-fg-muted" /> : s?.status === "completed" ? <CheckCircle2 className="size-4 text-success" /> : <XCircle className="size-4 text-danger" />}
          <h2 className="text-[15px] font-medium">
            {!finished ? "Importando" : s?.status === "completed" ? "Importación completada" : "La importación ha fallado"} <span className="font-mono text-fg-subtle">#{runId}</span>
          </h2>
          <span className="ml-2 truncate text-[13px] text-fg-muted">{preview?.fileName}</span>
        </div>

        {!finished && (
          <div className="mt-4">
            <div className="flex justify-between text-[13px] text-fg-muted">
              <span>{PHASES[p?.phase ?? "reading"]}</span>
              <span className="tabular font-mono">{p ? `${nf.format(p.processed)}${p.total ? ` / ${nf.format(p.total)}` : ""} filas` : "Preparando…"}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Progreso de la importación">
              <div className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out" style={{ width: `${p?.phase === "reading" ? pct : 100}%` }} />
            </div>
            {p && (
              <p className="mt-2 font-mono text-[12px] text-fg-subtle">
                {nf.format(p.inserted)} nuevas · {nf.format(p.updated)} actualizadas · {nf.format(p.failed)} descartadas · {nf.format(p.warnings)} avisos
              </p>
            )}
          </div>
        )}

        {finished && s?.status === "failed" && <p className="mt-3 text-[14px] text-danger">{s.error ?? s.report?.error ?? "Error desconocido"}</p>}

        {rep && (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                ["Filas leídas", rep.totals.rows],
                ["Nuevas", rep.totals.inserted],
                ["Actualizadas", rep.totals.updated],
                ["Descartadas", rep.totals.failed],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-surface-2 p-3">
                  <div className="text-[12px] text-fg-subtle">{k}</div>
                  <div className="tabular mt-1 font-mono text-[20px]">{nf.format(v as number)}</div>
                </div>
              ))}
            </div>
            <p className="text-[13px] text-fg-muted">
              {rep.validation.hasSummary ? (rep.validation.allMatch ? "Los conteos cuadran con la hoja RESUMEN." : "Hay diferencias con la hoja RESUMEN: revisa el detalle abajo.") : "El archivo no trae hoja RESUMEN para validar."}{" "}
              {nf.format(rep.duplicates.leads)} leads en grupos de duplicados probables · {nf.format(rep.cities.byPostal + rep.cities.byGeo + rep.cities.byGeoWide)} ciudades inferidas · {(rep.durationMs / 1000).toFixed(1)} s
            </p>
            {s!.errors.length > 0 && (
              <details className="rounded-xl border border-border">
                <summary className="cursor-pointer px-4 py-2.5 text-[13px] text-fg-muted">
                  {s!.errors.length >= 200 ? "Primeras 200 incidencias" : `${s!.errors.length} incidencias`} (errores descartan la fila; avisos solo afectan a un campo)
                </summary>
                <div className="max-h-72 overflow-auto border-t border-border scrollbar-thin">
                  <table className="w-full text-[12px]">
                    <tbody>
                      {s!.errors.map((e, i) => (
                        <tr key={i} className="border-b border-border last:border-0">
                          <td className={cn("px-3 py-1.5", e.level === "error" ? "text-danger" : "text-warning")}>{e.level === "error" ? "Error" : "Aviso"}</td>
                          <td className="px-3 py-1.5 font-mono text-fg-subtle">
                            {e.sheet} · fila {e.row_number}
                          </td>
                          <td className="px-3 py-1.5 text-fg-muted">{e.field}</td>
                          <td className="px-3 py-1.5">{e.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </div>
        )}

        {finished && (
          <div className="mt-5 flex gap-2">
            <Button variant="primary" onClick={reset}>
              Importar otro archivo
            </Button>
            <Button variant="secondary" onClick={() => router.push("/leads")}>
              Ver leads
            </Button>
          </div>
        )}
      </section>
    );
  }

  // ---------------- Paso 2: mapeo ----------------
  if (preview && mapping) {
    const mapped = CANONICAL_FIELDS.filter((f) => mapping.columns[f]).length;
    const missingRequired = REQUIRED.filter((f) => !mapping.columns[f]);
    const missingProvince = isRegionMissing(mapping);
    const usedHeaders = new Set(Object.values(mapping.columns).filter(Boolean));
    const setCol = (f: CanonicalField, h: string) => setMapping({ ...mapping, columns: { ...mapping.columns, [f]: h || null } });
    const setConst = (f: CanonicalField, v: string) => {
      const constants = { ...mapping.constants };
      if (v) constants[f] = v;
      else delete constants[f];
      setMapping({ ...mapping, constants });
    };
    const totalRows = preview.sheets.filter((s) => !mapping.skipSheets.includes(s.name)).reduce((a, s) => a + s.estimatedRows, 0);

    return (
      <section className="rounded-2xl border border-border bg-surface shadow-sm">
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-6 py-4">
          <FileSpreadsheet className="size-4 text-fg-muted" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-medium">{preview.fileName}</h2>
            <p className="text-[13px] text-fg-muted">
              {mapped} de {CANONICAL_FIELDS.length} campos asignados
              {preview.kind === "xlsx" && ` · ${preview.sheets.length} hojas · ~${nf.format(totalRows)} filas a importar`}
            </p>
          </div>
          {preview.savedMappings.length > 0 && (
            <select
              aria-label="Aplicar un mapeo guardado"
              className="h-8 rounded-lg border border-border bg-surface px-2 text-[13px]"
              defaultValue=""
              onChange={(e) => {
                const m = preview.savedMappings.find((x) => String(x.id) === e.target.value);
                if (m) setMapping({ ...m.mapping, constants: m.mapping.constants ?? {}, skipSheets: mapping.skipSheets });
              }}
            >
              <option value="">Mapeos guardados…</option>
              {preview.savedMappings.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          )}
          <Button variant="ghost" onClick={reset}>
            Cancelar
          </Button>
        </div>

        {preview.kind === "xlsx" && preview.sheets.length > 1 && (
          <fieldset className="border-b border-border px-6 py-4">
            <legend className="mb-2 text-[13px] text-fg-subtle">Hojas a importar</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {preview.sheets.map((s) => {
                const checked = !mapping.skipSheets.includes(s.name);
                return (
                  <label key={s.name} className="flex items-center gap-2 text-[13px]">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) => setMapping({ ...mapping, skipSheets: v ? mapping.skipSheets.filter((x) => x !== s.name) : [...mapping.skipSheets, s.name] })}
                    />
                    {s.name} <span className="font-mono text-[12px] text-fg-subtle">{nf.format(s.estimatedRows)}</span>
                  </label>
                );
              })}
            </div>
            <p className="mt-2 text-[12px] text-fg-subtle">Las columnas se leen de la hoja «{preview.previewSheet}»; el resto de hojas deben tener las mismas cabeceras</p>
          </fieldset>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[12px] text-fg-subtle">
                <th className="px-6 py-2 font-normal">Campo del CRM</th>
                <th className="px-3 py-2 font-normal">Columna del archivo</th>
                <th className="px-3 py-2 font-normal">Ejemplo</th>
              </tr>
            </thead>
            <tbody>
              {CANONICAL_FIELDS.map((f) => {
                const col = mapping.columns[f] ?? NONE;
                const example = col ? preview.sample.map((r) => r[col]).find((v) => v != null && v !== "") : null;
                const constant = CONSTANT_FIELDS[f];
                const required = REQUIRED.includes(f) || (f === "provincia" && missingProvince);
                return (
                  <tr key={f} className={cn("border-b border-border last:border-0", required && !col && "bg-danger-soft/40")}>
                    <td className="px-6 py-2">
                      <label htmlFor={`map-${f}`} className="text-fg">
                        {FIELD_LABELS[f]}
                      </label>
                      {REQUIRED.includes(f) && <span className="ml-1.5 text-[12px] text-danger">obligatorio</span>}
                      <div className="font-mono text-[11px] text-fg-subtle">{f}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <select id={`map-${f}`} value={col} onChange={(e) => setCol(f, e.target.value)} className="h-8 w-52 rounded-lg border border-border bg-surface px-2 text-[13px]">
                          <option value="">No importar</option>
                          {preview.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                              {usedHeaders.has(h) && h !== col ? " (ya asignada)" : ""}
                            </option>
                          ))}
                        </select>
                        {!col && constant?.options && (
                          <select aria-label={constant.label} value={mapping.constants[f] ?? ""} onChange={(e) => setConst(f, e.target.value)} className="h-8 w-48 rounded-lg border border-border bg-surface px-2 text-[13px]">
                            <option value="">{constant.label}…</option>
                            {constant.options.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </td>
                    <td className="max-w-80 truncate px-3 py-2 font-mono text-[12px] text-fg-muted" title={example != null ? String(example) : undefined}>
                      {example != null ? String(example) : <span className="text-fg-subtle">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-4">
          <Input value={saveAs} onChange={(e) => setSaveAs(e.target.value)} placeholder="Guardar este mapeo como… (opcional)" aria-label="Nombre para guardar el mapeo" className="w-72" maxLength={60} />
          <div className="ml-auto flex items-center gap-3">
            {(missingRequired.length > 0 || missingProvince) && (
              <span className="flex items-center gap-1.5 text-[13px] text-danger">
                <AlertTriangle className="size-4" />
                {missingRequired.length ? "Falta el nombre del negocio" : "Falta la provincia o el departamento (columna o valor fijo)"}
              </span>
            )}
            <Button variant="primary" disabled={starting || missingRequired.length > 0 || missingProvince} onClick={start}>
              {starting && <Loader2 className="animate-spin" />}
              Importar
            </Button>
          </div>
        </div>
        <p className="px-6 pb-4 text-[12px] text-fg-subtle">
          Re-importar es seguro: los leads se actualizan por su ID de fuente y nunca se tocan los datos del CRM (etapa, vendedor, notas, consentimiento). Sin ID de fuente se genera una clave estable a partir del nombre, la dirección, el postal y el teléfono.
        </p>
      </section>
    );
  }

  // ---------------- Paso 1: archivo ----------------
  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files[0];
        if (f) upload(f);
      }}
      className={cn("flex flex-col items-center justify-center rounded-2xl border border-dashed bg-surface px-6 py-12 text-center transition-colors", dragging ? "border-accent bg-accent-soft" : "border-border-strong")}
    >
      <div className="mb-3 flex size-10 items-center justify-center rounded-xl border border-border bg-surface text-fg-muted shadow-sm">
        {uploading ? <Loader2 className="size-[18px] animate-spin" /> : <UploadCloud className="size-[18px]" />}
      </div>
      <h2 className="text-[15px] font-medium">{uploading ? "Leyendo el archivo…" : "Importar leads desde Excel o CSV"}</h2>
      <p className="mt-1 max-w-md text-[14px] text-fg-muted">Arrastra el archivo aquí o elígelo. Después podrás asignar cada columna a un campo del CRM antes de importar</p>
      <input ref={input} type="file" accept=".xlsx,.csv" className="sr-only" aria-label="Elegir archivo" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      <Button className="mt-4" variant="primary" disabled={uploading} onClick={() => input.current?.click()}>
        Elegir archivo
      </Button>
      <p className="mt-3 text-[12px] text-fg-subtle">.xlsx o .csv · hasta 60 MB</p>
    </section>
  );
}
