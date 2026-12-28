"use client";

import { useQuery } from "@tanstack/react-query";
import { geoArea, geoConicConformal, geoMercator, geoPath } from "d3-geo";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/primitives";
import { type CatalogPais, COUNTRY_META } from "@/lib/country";
import { cn, nf } from "@/lib/utils";

interface ProvinceFeature {
  type: "Feature";
  properties: { code: string; name: string };
  geometry: GeoJSON.Geometry;
}
interface Collection {
  type: "FeatureCollection";
  features: ProvinceFeature[];
}

export interface ProvinceValue {
  code: string;
  name: string;
  value: number;
}

/**
 * d3-geo trabaja en la esfera: un anillo exterior con la orientación de RFC 7946 se interpreta
 * como "todo el globo menos el polígono". Si el área sale mayor que una semiesfera, se invierten los anillos.
 */
function rewind(c: Collection): Collection {
  const flip = (g: GeoJSON.Geometry): GeoJSON.Geometry => {
    if (g.type === "Polygon") return { ...g, coordinates: g.coordinates.map((r) => [...r].reverse()) };
    if (g.type === "MultiPolygon") return { ...g, coordinates: g.coordinates.map((p) => p.map((r) => [...r].reverse())) };
    return g;
  };
  const fixPart = (g: GeoJSON.Geometry): GeoJSON.Geometry => {
    if (g.type === "MultiPolygon") {
      return { ...g, coordinates: g.coordinates.map((p) => (geoArea({ type: "Polygon", coordinates: p }) > 2 * Math.PI ? p.map((r) => [...r].reverse()) : p)) };
    }
    return geoArea(g as GeoJSON.Polygon) > 2 * Math.PI ? flip(g) : g;
  };
  return { ...c, features: c.features.map((f) => ({ ...f, geometry: fixPart(f.geometry) })) };
}

const STEPS = ["var(--seq-1)", "var(--seq-2)", "var(--seq-3)", "var(--seq-4)", "var(--seq-5)"];

/** Cortes de 5 clases por cuantiles (los valores van de cientos a decenas de miles). */
function breaks(values: number[]): number[] {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (!v.length) return [];
  // Cuantiles redondeados a 1–2 cifras significativas para una leyenda legible (300, 2500, 3000, 28 000…)
  const nice = (x: number) => {
    const p = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1);
    return Math.max(1, Math.round(x / p) * p);
  };
  const raw = [0.2, 0.4, 0.6, 0.8].map((q) => nice(v[Math.min(v.length - 1, Math.floor(q * v.length))]!));
  return raw.filter((x, i) => i === 0 || x > raw[i - 1]!);
}

function classOf(value: number, b: number[]): number {
  if (value <= 0) return -1;
  let i = 0;
  while (i < b.length && value >= b[i]!) i++;
  return Math.min(4, i);
}

const H = 440;

const GEO: Record<CatalogPais, { url: string; projection: () => ReturnType<typeof geoConicConformal> | ReturnType<typeof geoMercator> }> = {
  CA: { url: "/geo/canada-provinces.json", projection: () => geoConicConformal().parallels([49, 77]).rotate([96, 0]) },
  // Cerca del ecuador Mercator apenas deforma; San Andrés va ampliado en el propio GeoJSON
  CO: { url: "/geo/colombia-departamentos.json", projection: () => geoMercator() },
};

/** Mapa coroplético secuencial por provincia o departamento (un tono, claro→oscuro; en oscuro el ancla se invierte). */
export function RegionMap({ pais, values, metricLabel }: { pais: CatalogPais; values: ProvinceValue[]; metricLabel: string }) {
  const meta = COUNTRY_META[pais];
  const router = useRouter();
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  const [hover, setHover] = useState<{ code: string; x: number; y: number } | null>(null);
  const { data: geo } = useQuery({ queryKey: ["geo", pais], queryFn: () => fetch(GEO[pais].url).then((r) => r.json() as Promise<Collection>).then(rewind), staleTime: Infinity });

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.max(280, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const byCode = useMemo(() => new Map(values.map((v) => [v.code, v])), [values]);
  const b = useMemo(() => breaks(values.map((v) => v.value)), [values]);

  const shapes = useMemo(() => {
    if (!geo) return [];
    const projection = GEO[pais].projection().fitExtent(
      [
        [8, 8],
        [width - 8, H - 8],
      ],
      geo as unknown as GeoJSON.FeatureCollection,
    );
    const path = geoPath(projection);
    return geo.features.map((f) => ({ code: f.properties.code, d: path(f as unknown as GeoJSON.Feature) ?? "", centroid: path.centroid(f as unknown as GeoJSON.Feature) }));
  }, [geo, width, pais]);

  const h = hover ? byCode.get(hover.code) : null;
  const legend = b.length ? [0, ...b].map((lo, i) => ({ lo, hi: b[i] ?? null, color: STEPS[i]! })) : [];

  return (
    <div>
      <div ref={wrap} className="relative">
        {!geo ? (
          <Skeleton className="h-[440px] w-full" />
        ) : (
          <svg width={width} height={H} role="group" aria-label={`Mapa de ${meta.name} por ${meta.region.toLowerCase()}: ${metricLabel}`}>
            {shapes.map((s) => {
              const v = byCode.get(s.code);
              const c = classOf(v?.value ?? 0, b);
              return (
                <path
                  key={s.code}
                  d={s.d}
                  tabIndex={0}
                  role="link"
                  aria-label={`${v?.name ?? s.code}: ${nf.format(v?.value ?? 0)} ${metricLabel.toLowerCase()}. Abrir sus leads`}
                  fill={c < 0 ? "var(--surface-2)" : STEPS[c]}
                  stroke="var(--surface)"
                  strokeWidth={1}
                  className={cn("cursor-pointer outline-none transition-opacity duration-150 focus-visible:opacity-80", hover && hover.code !== s.code && "opacity-70")}
                  onPointerMove={(e) => {
                    const r = wrap.current!.getBoundingClientRect();
                    setHover({ code: s.code, x: e.clientX - r.left, y: e.clientY - r.top });
                  }}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover({ code: s.code, x: s.centroid[0], y: s.centroid[1] })}
                  onBlur={() => setHover(null)}
                  onClick={() => router.push(`/leads?provincia=${s.code}`)}
                  onKeyDown={(e) => e.key === "Enter" && router.push(`/leads?provincia=${s.code}`)}
                />
              );
            })}
          </svg>
        )}
        {h && hover && (
          <div className="pointer-events-none absolute z-10 rounded-lg border border-border bg-surface px-3 py-2 text-[12px] shadow-md" style={{ left: Math.min(hover.x + 12, width - 180), top: hover.y + 12 }}>
            <div className="tabular font-mono text-[13px] text-fg">{nf.format(h.value)}</div>
            <div className="text-fg-muted">
              {h.name} · {metricLabel.toLowerCase()}
            </div>
          </div>
        )}
      </div>
      {legend.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-fg-muted" aria-label="Leyenda de la escala">
          <span>{metricLabel}</span>
          {legend.map((l) => (
            <span key={l.color} className="flex items-center gap-1.5">
              <span aria-hidden className="h-2.5 w-5 rounded-sm" style={{ backgroundColor: l.color }} />
              <span className="tabular font-mono">{l.hi == null ? `≥ ${nf.format(l.lo)}` : l.lo === 0 ? `< ${nf.format(l.hi)}` : `${nf.format(l.lo)}–${nf.format(l.hi)}`}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
