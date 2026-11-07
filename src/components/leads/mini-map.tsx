"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** Estilo vectorial libre y sin clave (OpenFreeMap). En modo oscuro se invierte por CSS (.map-invert). */
export const MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";

export function MiniMap({ lat, lon, label }: { lat: number | null; lon: number | null; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (lat == null || lon == null || !ref.current) return;
    let map: import("maplibre-gl").Map | undefined;
    let cancelled = false;
    (async () => {
      try {
        const maplibre = await import("maplibre-gl");
        if (cancelled || !ref.current) return;
        map = new maplibre.Map({
          container: ref.current,
          style: MAP_STYLE,
          center: [lon, lat],
          zoom: 14,
          attributionControl: { compact: true },
          interactive: true,
          cooperativeGestures: true,
        });
        const el = document.createElement("div");
        el.className = "size-3.5 rounded-full border-2 border-white bg-[var(--accent)] shadow-sm";
        new maplibre.Marker({ element: el }).setLngLat([lon, lat]).addTo(map);
        map.on("error", () => setFailed(true));
      } catch {
        setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [lat, lon]);

  if (lat == null || lon == null) {
    return (
      <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-border text-[12px] text-fg-subtle">
        <MapPin className="mr-1.5 size-3.5" /> Sin coordenadas
      </div>
    );
  }
  return (
    <div className="relative">
      <div ref={ref} role="region" aria-label={`Mapa de ubicación de ${label}`} className="map-invert h-40 overflow-hidden rounded-xl border border-border bg-surface-2" />
      {failed && <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-surface-2 text-[12px] text-fg-subtle">No se pudo cargar el mapa</div>}
      <a
        href={`https://www.google.com/maps/search/?api=1&query=${lat},${lon}`}
        target="_blank"
        rel="noreferrer"
        className="absolute bottom-2 right-2 rounded-md border border-border bg-surface px-2 py-1 text-[12px] text-fg shadow-sm transition-colors hover:bg-surface-2"
      >
        Abrir en Google Maps
      </a>
    </div>
  );
}
