// Pure color helpers for the accent picker (tested in lib/color.test.ts).

export const rgbToHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase();

/** Average of the opaque pixels in an RGBA buffer (a 3×3 patch under the pin); null when every pixel is transparent. */
export const averageColor = (rgba: ArrayLike<number>): string | null => {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if ((rgba[i + 3] ?? 0) < 32) continue;
    r += rgba[i]!; g += rgba[i + 1]!; b += rgba[i + 2]!; n++;
  }
  return n ? rgbToHex(r / n, g / n, b / n) : null;
};

/** Hosts the logo proxy will fetch from: our CDN and R2 public buckets only. */
export const allowedLogoUrl = (raw: string): URL | null => {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const h = u.hostname.toLowerCase();
  if (h === "cdn.alisamadii.com" || h.endsWith(".alisamadii.com") || h.endsWith(".r2.dev")) return u;
  return null;
};
