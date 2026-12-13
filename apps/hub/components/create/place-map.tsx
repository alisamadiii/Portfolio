"use client";

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

import { applyGoogleLook, STYLE_URL } from "@/components/local-rank/rank-map";

/** Static mini map centered on the picked listing, with a coral pin. */
export function PlaceMap({ lat, lng }: { lat: number; lng: number }) {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current,
      style: STYLE_URL,
      center: [lng, lat],
      zoom: 14.5,
      interactive: false,
      attributionControl: false,
    });
    m.on("style.load", () => applyGoogleLook(m));

    const pin = document.createElement("div");
    pin.className = "size-4 rounded-full border-[3px] border-surface bg-coral shadow-[0_0_0_6px_var(--color-coral-soft)]";
    new maplibregl.Marker({ element: pin }).setLngLat([lng, lat]).addTo(m);

    return () => m.remove();
  }, [lat, lng]);

  return <div ref={el} className="hub-light h-40 w-full bg-subtle" />;
}
