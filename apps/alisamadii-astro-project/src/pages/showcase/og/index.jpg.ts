import type { APIRoute } from "astro";
import { listShowcase } from "../../../lib/showcase";
import { showcaseIndexOg } from "../../../lib/og/showcase";
import { imageCache, jpegResponse } from "../../../lib/og/cache";

// Share image for /showcase: the newest previews, redrawn whenever a new one is added.
export const prerender = false;

const cached = imageCache();

export const GET: APIRoute = async () => {
  const list = await listShowcase();
  const newest = list.filter((p) => p.hasPoster).slice(0, 3).map((p) => p.slug).join(",");
  try {
    return jpegResponse(await cached("index", newest, () => showcaseIndexOg(list)));
  } catch (err) {
    console.error("showcase og:", err);
    return new Response("Unavailable", { status: 503 });
  }
};
