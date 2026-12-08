export type RankCheck = {
  label: string;
  lat: number;
  lng: number;
  status: "pending" | "running" | "done" | "error";
  /** 1-based organic position, null = not in the first `total` results. */
  rank: number | null;
  total: number;
  top: string[];
};

export type RankData = { keyword: string; spacingMiles: number; size: number; checks: RankCheck[] };

const MILE_DEG_LAT = 1 / 69;

/** size×size points centered on (lat, lng), `spacing` miles apart. */
export function gridPoints(lat: number, lng: number, size: number, spacingMiles: number) {
  const half = (size - 1) / 2;
  const lngDeg = MILE_DEG_LAT / Math.cos((lat * Math.PI) / 180);
  const out: { label: string; lat: number; lng: number }[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const dy = (half - r) * spacingMiles;
      const dx = (c - half) * spacingMiles;
      const center = r === half && c === half;
      out.push({
        label: center ? "Business" : `${Math.abs(dy)}mi ${dy >= 0 ? "N" : "S"}, ${Math.abs(dx)}mi ${dx >= 0 ? "E" : "W"}`,
        lat: +(lat + dy * MILE_DEG_LAT).toFixed(6),
        lng: +(lng + dx * lngDeg).toFixed(6),
      });
    }
  }
  return out;
}

/** Maps search viewport-centered on a point (zoom 14 ≈ the neighborhood a phone user sees). */
export function rankSearchUrl(keyword: string, lat: number, lng: number) {
  return `https://www.google.com/maps/search/${encodeURIComponent(keyword).replace(/%20/g, "+")}/@${lat},${lng},14z?hl=en`;
}
