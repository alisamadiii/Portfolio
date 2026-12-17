"use client";

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

// Free vector tiles, no key. One place to swap the provider.
const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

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

function applyGoogleLook(m: maplibregl.Map) {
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
