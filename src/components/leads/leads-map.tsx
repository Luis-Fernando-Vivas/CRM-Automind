"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoJSONSource, Map as MlMap, MapLayerMouseEvent } from "maplibre-gl";
import { Loader2, MapPinOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { useCountry, useUsedCountries } from "@/components/app/country-context";
import { ALL, COUNTRY_META, type CountryMeta } from "@/lib/country";
import type { LeadFilter } from "@/lib/leads/filters";
import { cn, nf } from "@/lib/utils";
import { MAP_STYLE } from "./mini-map";

/**
 * Colores de datos del mapa. Se usan los valores del tema claro también en oscuro:
 * en oscuro el lienzo se invierte (invert + hue-rotate 180°), lo que conserva el tono
 * y produce la variante clara adecuada para fondo oscuro.
 */
const ACCENT = "#2b4fc4";
const CONTEXT = "#8a8f9c";
const RING = "#ffffff";

type PointTuple = [number, number, number, number, string];
type ClusterTuple = [number, number, number, number, number | null];
interface GeoResponse {
  mode: "points" | "clusters";
  total: number;
  ms: number;
  points?: PointTuple[];
  clusters?: ClusterTuple[];
}

interface Hover {
  x: number;
  y: number;
  title: string;
  detail: string;
}

function toGeoJSON(r: GeoResponse): GeoJSON.FeatureCollection {
  if (r.mode === "points") {
    return {
      type: "FeatureCollection",
      features: (r.points ?? []).map(([id, lon, lat, score, nombre]) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [lon, lat] },
        properties: { kind: "point", id, score, nombre, hot: score >= 70 ? 1 : 0 },
      })),
    };
  }
  return {
    type: "FeatureCollection",
    features: (r.clusters ?? []).map(([lon, lat, count, maxScore, id]) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [lon, lat] },
      properties: { kind: "cluster", count, maxScore, id: id ?? -1, label: count >= 1000 ? `${Math.round(count / 100) / 10}k` : String(count) },
    })),
  };
}

const unionBounds = (all: CountryMeta["bounds"][]): CountryMeta["bounds"] => [
  [Math.min(...all.map((b) => b[0][0])), Math.min(...all.map((b) => b[0][1]))],
  [Math.max(...all.map((b) => b[1][0])), Math.max(...all.map((b) => b[1][1]))],
];

export function LeadsMap({ filter, q, onOpen, className }: { filter: LeadFilter; q: string; onOpen: (id: number) => void; className?: string }) {
  const { pais, meta } = useCountry();
  // En "Todos" el encuadre abarca los países con leads: hay que esperar a conocerlos
  const { data: used, isError } = useUsedCountries();
  const waiting = pais === ALL && !used && !isError;
  const bounds = pais === ALL && used?.length ? unionBounds(used.map((u) => COUNTRY_META[u.pais].bounds)) : meta.bounds;
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const reqRef = useRef<AbortController | null>(null);
  const queryRef = useRef({ filter, q });
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<{ total: number; ms: number; mode: string } | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const [failed, setFailed] = useState(false);
  queryRef.current = { filter, q };

  const load = async () => {
    const map = mapRef.current;
    if (!map) return;
    reqRef.current?.abort();
    const ctrl = new AbortController();
    reqRef.current = ctrl;
    const b = map.getBounds();
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    setLoading(true);
    try {
      const res = await fetch("/api/leads/geo", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...queryRef.current,
          zoom: map.getZoom(),
          bbox: [clamp(b.getWest(), -180, 180), clamp(b.getSouth(), -90, 90), clamp(b.getEast(), -180, 180), clamp(b.getNorth(), -90, 90)],
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as GeoResponse;
      (map.getSource("leads") as GeoJSONSource | undefined)?.setData(toGeoJSON(data));
      setInfo({ total: data.total, ms: data.ms, mode: data.mode });
      setLoading(false);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setLoading(false);
    }
  };

  // Crear el mapa una vez
  useEffect(() => {
    if (waiting || !ref.current) return;
    let map: MlMap | undefined;
    let cancelled = false;
    let timer: number | undefined;
    (async () => {
      try {
        const maplibre = await import("maplibre-gl");
        if (cancelled || !ref.current) return;
        map = new maplibre.Map({ container: ref.current, style: MAP_STYLE, bounds, fitBoundsOptions: { padding: 24 }, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
        map.touchZoomRotate.disableRotation();
        map.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
        mapRef.current = map;
        map.on("error", (e) => {
          if (String((e as { error?: Error }).error?.message ?? "").includes("style")) setFailed(true);
        });
        map.on("load", () => {
          if (!map) return;
          map.addSource("leads", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          map.addLayer({
            id: "clusters",
            type: "circle",
            source: "leads",
            filter: ["==", ["get", "kind"], "cluster"],
            paint: {
              "circle-color": ACCENT,
              "circle-opacity": 0.82,
              // Escala logarítmica: 1 → 6 px, 10 → 9, 100 → 13, 1000 → 18, 10 000 → 24, 50 000 → 29
              "circle-radius": ["interpolate", ["linear"], ["log10", ["max", 1, ["get", "count"]]], 0, 6, 1, 9, 2, 13, 3, 18, 4, 24, 4.7, 29],
              "circle-stroke-width": 2,
              "circle-stroke-color": RING,
            },
          });
          map.addLayer({
            id: "cluster-labels",
            type: "symbol",
            source: "leads",
            filter: ["all", ["==", ["get", "kind"], "cluster"], [">", ["get", "count"], 1]],
            layout: { "text-field": ["get", "label"], "text-size": 11, "text-font": ["Noto Sans Regular"], "text-allow-overlap": true },
            paint: { "text-color": "#ffffff" },
          });
          map.addLayer({
            id: "points",
            type: "circle",
            source: "leads",
            filter: ["==", ["get", "kind"], "point"],
            paint: {
              "circle-color": ["case", ["==", ["get", "hot"], 1], ACCENT, CONTEXT],
              "circle-radius": ["case", ["==", ["get", "hot"], 1], 6, 4.5],
              "circle-stroke-width": 2,
              "circle-stroke-color": RING,
            },
          });
          map.addLayer({
            id: "points-hit",
            type: "circle",
            source: "leads",
            filter: ["==", ["get", "kind"], "point"],
            paint: { "circle-radius": 12, "circle-opacity": 0 },
          });

          const onClick = (e: MapLayerMouseEvent) => {
            const f = e.features?.[0];
            if (!f) return;
            const p = f.properties as { kind: string; id?: number };
            if (p.kind === "cluster") {
              if (p.id && p.id > 0) return onOpen(p.id);
              map!.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: Math.min(map!.getZoom() + 2.5, 16), duration: 450 });
            } else if (p.id) onOpen(p.id);
          };
          map.on("click", "clusters", onClick);
          map.on("click", "points-hit", onClick);
          for (const layer of ["clusters", "points-hit"]) {
            map.on("mousemove", layer, (e) => {
              map!.getCanvas().style.cursor = "pointer";
              const p = e.features?.[0]?.properties as Record<string, string | number> | undefined;
              if (!p) return;
              setHover(
                p.kind === "cluster"
                  ? { x: e.point.x, y: e.point.y, title: `${nf.format(Number(p.count))} ${Number(p.count) === 1 ? "lead" : "leads"}`, detail: `Score máximo ${p.maxScore} · clic para acercar` }
                  : { x: e.point.x, y: e.point.y, title: String(p.nombre), detail: `Score ${p.score} · clic para abrir la ficha` },
              );
            });
            map.on("mouseleave", layer, () => {
              map!.getCanvas().style.cursor = "";
              setHover(null);
            });
          }
          map.on("moveend", () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(load, 120);
          });
          setReady(true);
          load();
        });
      } catch {
        setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      reqRef.current?.abort();
      map?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);

  // Recargar cuando cambian filtros o búsqueda
  const key = JSON.stringify({ filter, q });
  useEffect(() => {
    if (ready) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);

  if (failed) {
    return <EmptyState className={cn("h-full", className)} icon={<MapPinOff />} title="No se pudo cargar el mapa" description="El mapa base necesita conexión a internet (teselas de OpenFreeMap). La vista de tabla sigue disponible" />;
  }

  return (
    <div className={cn("relative h-full min-h-80", className)}>
      <div ref={ref} role="region" aria-label="Mapa de leads con los filtros actuales" className={cn("map-invert h-full w-full bg-surface-2 transition-opacity duration-200", loading && info && "opacity-80")} />

      <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-2">
        <div className="pointer-events-auto rounded-lg border border-border bg-surface px-3 py-2 text-[12px] shadow-sm">
          <div className="flex items-center gap-2">
            <span className="tabular font-mono text-[13px] text-fg">{info ? nf.format(info.total) : "—"}</span>
            <span className="text-fg-muted">{info?.total === 1 ? "lead en esta zona" : "leads en esta zona"}</span>
            {loading && <Loader2 className="size-3.5 animate-spin text-fg-subtle" />}
          </div>
          <ul className="mt-2 space-y-1 text-fg-muted" aria-label="Leyenda">
            {info?.mode === "points" ? (
              <>
                <li className="flex items-center gap-2">
                  <span className="size-3 rounded-full border-2 border-white" style={{ backgroundColor: "var(--chart-accent)" }} /> Caliente (score ≥ 70)
                </li>
                <li className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full border-2 border-white" style={{ backgroundColor: "var(--chart-context)" }} /> Resto de leads
                </li>
              </>
            ) : (
              <li className="flex items-center gap-2">
                <span className="size-3 rounded-full border-2 border-white" style={{ backgroundColor: "var(--chart-accent)" }} /> Agrupación · el número son leads
              </li>
            )}
          </ul>
        </div>
      </div>

      {hover && (
        <div className="pointer-events-none absolute z-10 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[12px] shadow-md" style={{ left: hover.x + 12, top: hover.y + 12 }}>
          <div className="text-[13px] text-fg">{hover.title}</div>
          <div className="text-fg-muted">{hover.detail}</div>
        </div>
      )}
    </div>
  );
}
