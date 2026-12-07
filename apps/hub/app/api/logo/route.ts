import { NextResponse } from "next/server";

import { allowedLogoUrl } from "@/lib/color";

// Same-origin copy of a logo for the accent picker's canvas: the CDN sends no
// CORS headers, so a cross-origin <img> would taint the canvas and block
// getImageData. Only our CDN / R2 hosts, images only, 2 MB cap.
export async function GET(req: Request) {
  const url = allowedLogoUrl(new URL(req.url).searchParams.get("url") ?? "");
  if (!url) return NextResponse.json({ error: "Not a logo URL" }, { status: 400 });
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!res?.ok) return NextResponse.json({ error: "Couldn't load the logo" }, { status: 502 });
  const type = res.headers.get("content-type") ?? "";
  if (!type.startsWith("image/")) return NextResponse.json({ error: "Not an image" }, { status: 415 });
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > 2_000_000) return NextResponse.json({ error: "Image too large" }, { status: 413 });
  return new Response(bytes, { headers: { "content-type": type, "cache-control": "public, max-age=3600" } });
}
