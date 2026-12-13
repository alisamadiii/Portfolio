"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { Star } from "lucide-react";
import "maplibre-gl/dist/maplibre-gl.css";

import { rankBucket, rankLabel, type RankBucket } from "@workspace/trpc/lib/local-rank-shared";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { cn } from "@workspace/ui/lib/utils";

import { Badge } from "@/components/ds/ui/badge";

type Scan = RouterOutputs["localRank"]["getScan"];
type Point = Scan["points"][number];

export type MapPadding = { top: number; right: number; bottom: number; left: number };

// Free vector tiles, no key. One place to swap the provider.
export const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

// Google Maps' default palette (sampled from a Maps screenshot), painted over
// Liberty's layers so the map reads like the one clients know. Map paint
// colors, not UI tokens: the circles and panels still use the DS tokens.
const GOOGLE_LOOK = {
  land: "#f3efe9",
  water: "#9cc7f5",
  park: "#c3e5a6",
  wood: "#cde8b4",
  grass: "#c8e6ad",
  pitch: "#d6e9c6",
  hospital: "#f7e3e3",
  school: "#efeedc",
  sand: "#f0e8d2",
  aero: "#ebe8e2",
  building: "#e8e4dd",
  motorway: "#c2bddb",
  motorwayCasing: "#aca6cc",
  primary: "#ffffff",
  primaryCasing: "#d9d4e5",
  minor: "#ffffff",
  minorCasing: "#e6e2dc",
  rail: "#d8d3cc",
  roadText: "#5f6368",
  placeText: "#3c4043",
};

export function applyGoogleLook(m: maplibregl.Map) {
  const G = GOOGLE_LOOK;
  const set = (id: string, prop: string, value: string) => {
    if (m.getLayer(id)) m.setPaintProperty(id, prop, value);
  };
  set("background", "background-color", G.land);
  set("water", "fill-color", G.water);
  for (const id of ["waterway_river", "waterway_other", "waterway_tunnel"]) set(id, "line-color", G.water);
  set("park", "fill-color", G.park);
  set("park", "fill-outline-color", G.park);
  set("park_outline", "line-color", G.park);
  set("landcover_wood", "fill-color", G.wood);
  set("landcover_grass", "fill-color", G.grass);
  set("landuse_residential", "fill-color", "rgba(0,0,0,0)");
  for (const id of ["landuse_pitch", "landuse_track", "landuse_cemetery"]) set(id, "fill-color", G.pitch);
  set("landuse_hospital", "fill-color", G.hospital);
  set("landuse_school", "fill-color", G.school);
  set("landcover_sand", "fill-color", G.sand);
  set("aeroway_fill", "fill-color", G.aero);
  set("building", "fill-color", G.building);
  set("building", "fill-outline-color", G.building);
  set("building-3d", "fill-extrusion-color", G.building);
  for (const layer of m.getStyle().layers) {
    const id = layer.id;
    if (/_motorway(_link)?_casing$/.test(id)) set(id, "line-color", G.motorwayCasing);
    else if (/_motorway(_link)?$/.test(id)) set(id, "line-color", G.motorway);
    else if (/_(trunk_primary|secondary_tertiary|link)_casing$/.test(id)) set(id, "line-color", G.primaryCasing);
    else if (/_(trunk_primary|secondary_tertiary|link)$/.test(id)) set(id, "line-color", G.primary);
    else if (/_(minor|street|service_track|path_pedestrian)_casing$/.test(id)) set(id, "line-color", G.minorCasing);
    else if (/_(minor|street|service_track)$/.test(id)) set(id, "line-color", G.minor);
    else if (layer.type === "line" && /rail/.test(id)) set(id, "line-color", G.rail);
  }
  for (const id of ["highway-name-minor", "highway-name-major", "poi_r20", "poi_r7", "poi_r1"]) {
    set(id, "text-color", G.roadText);
  }
  for (const id of ["label_other", "label_village", "label_town", "label_city"]) set(id, "text-color", G.placeText);
}

const CIRCLE =
  "flex size-8 cursor-pointer select-none items-center justify-center rounded-full border-2 border-surface text-[12px] font-semibold leading-none";
export const BUCKET_CLASS: Record<RankBucket, string> = {
  top3: "bg-success text-surface",
  top10: "bg-warning text-on-coral",
  top20: "bg-coral text-on-coral",
  low: "bg-danger text-surface",
  pending: "bg-faint/40 text-dim animate-pulse",
};

/**
 * The map under the whole page: the listing pinned at the center and, when a
 * scan is selected, one circle per grid point with the rank at that spot.
 * `padding` keeps the fitted grid clear of the panels floating over the map.
 * Loaded with ssr: false (MapLibre needs window).
 */
export function RankMap({
  center,
  placeId,
  scanId,
  points,
  businessName,
  padding,
  className,
}: {
  center: { lat: number; lng: number };
  placeId: string | null;
  scanId: string | null;
  points: Point[];
  businessName: string | null;
  padding: MapPadding;
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const fitted = useRef<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = points.find((p) => p.id === selectedId) ?? null;

  useEffect(() => {
    if (!container.current || map.current) return;
    const m = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL,
      center: [center.lng, center.lat],
      zoom: 12,
      attributionControl: { compact: true },
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    m.on("style.load", () => applyGoogleLook(m));
    map.current = m;
    const owned = markers.current;
    return () => {
      owned.forEach((mk) => mk.remove());
      owned.clear();
      m.remove();
      map.current = null;
    };
    // The map is created once; the props drive the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The listing's pin follows the center (Settings can move it).
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    let pin = markers.current.get("pin");
    if (!pin) {
      // MapLibre owns the outer element's classes (absolute positioning);
      // our styling lives on a child.
      const wrap = document.createElement("div");
      const el = document.createElement("div");
      el.className = "size-4 rounded-full border-[3px] border-surface bg-ink ring-2 ring-ink/30";
      wrap.appendChild(el);
      // Position before adding: MapLibre projects the marker on add.
      pin = new maplibregl.Marker({ element: wrap }).setLngLat([center.lng, center.lat]).addTo(m);
      markers.current.set("pin", pin);
    } else {
      pin.setLngLat([center.lng, center.lat]);
    }
    (pin.getElement().firstElementChild as HTMLElement).title = businessName ?? "Your listing";
  }, [center.lat, center.lng, businessName]);

  // Markers follow the points: update in place so a running scan doesn't flicker.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const seen = new Set<string>(["pin"]);
    for (const point of points) {
      seen.add(point.id);
      const bucket = rankBucket(point.rank, point.fetched);
      let marker = markers.current.get(point.id);
      if (!marker) {
        const wrap = document.createElement("div");
        const el = document.createElement("button");
        el.type = "button";
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          setSelectedId((current) => (current === point.id ? null : point.id));
        });
        wrap.appendChild(el);
        marker = new maplibregl.Marker({ element: wrap }).setLngLat([point.lng, point.lat]).addTo(m);
        markers.current.set(point.id, marker);
      }
      const el = marker.getElement().firstElementChild as HTMLElement;
      const failed = !point.fetched && Boolean(point.error);
      el.className = cn(
        CIRCLE,
        failed ? "border-dashed border-line-strong bg-surface text-dim" : BUCKET_CLASS[bucket],
        point.id === selectedId && "ring-2 ring-ink ring-offset-1"
      );
      el.textContent = failed ? "!" : rankLabel(point.rank, point.fetched);
      el.title = failed ? "Couldn't read this point" : `Rank ${rankLabel(point.rank, point.fetched) || "pending"}`;
    }
    for (const [id, marker] of markers.current) {
      if (!seen.has(id)) {
        marker.remove();
        markers.current.delete(id);
      }
    }
  }, [points, selectedId]);

  // Fit the view once per scan (or center on the listing when there is none).
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const key = scanId ?? `center:${center.lat},${center.lng}`;
    if (fitted.current === key) return;
    if (scanId && points.length === 0) return;
    fitted.current = key;
    setSelectedId(null);
    if (!scanId) {
      m.jumpTo({ center: [center.lng, center.lat], zoom: 12, padding });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    for (const p of points) bounds.extend([p.lng, p.lat]);
    m.fitBounds(bounds, { padding, duration: 0, maxZoom: 14 });
  }, [scanId, points, center.lat, center.lng, padding]);

  // Clear the selection when clicking the map itself.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const clear = () => setSelectedId(null);
    m.on("click", clear);
    return () => {
      m.off("click", clear);
    };
  }, []);

  return (
    <div className={cn("relative size-full", className)}>
      <div ref={container} className="hub-light size-full" />
      {selected && <PointCard point={selected} ownPlaceId={placeId} onClose={() => setSelectedId(null)} />}
    </div>
  );
}

/** Who shows up at the clicked point. Sits above the legend, bottom left. */
function PointCard({ point, ownPlaceId, onClose }: { point: Point; ownPlaceId: string | null; onClose: () => void }) {
  return (
    <div className="absolute bottom-14 left-4 z-10 flex w-[280px] max-w-[calc(100%-32px)] flex-col gap-2 rounded-card border border-line bg-surface/95 p-3 backdrop-blur max-md:right-4 max-md:w-auto max-md:max-w-none">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-ink">
          {point.fetched ? `You rank ${rankLabel(point.rank)} here` : point.error ? "Couldn't read this point" : "Still checking"}
        </span>
        <button type="button" onClick={onClose} className="text-[13px] text-dim hover:text-ink">
          Close
        </button>
      </div>
      {point.topResults.length > 0 ? (
        <ol className="flex flex-col gap-1.5">
          {point.topResults.map((r) => {
            const you = ownPlaceId != null && ownPlaceId === r.placeId;
            return (
              <li key={`${r.rank}-${r.placeId ?? r.title}`} className="flex items-center gap-2 text-[13px]">
                <span className="w-4 shrink-0 text-right text-faint">{r.rank}</span>
                <span className={cn("min-w-0 flex-1 truncate", you ? "font-semibold text-ink" : "text-ink-2")}>
                  {r.title}
                </span>
                {r.rating != null && (
                  <span className="flex shrink-0 items-center gap-0.5 text-xs text-dim">
                    <Star className="size-3 fill-coral text-coral" aria-hidden />
                    {r.rating.toFixed(1)}
                  </span>
                )}
                {you && <Badge tone="coral">You</Badge>}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-[13px] text-dim">{point.fetched ? "No results at this point." : "Results arrive as the scan runs."}</p>
      )}
    </div>
  );
}
