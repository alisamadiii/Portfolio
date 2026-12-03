import type { APIRoute } from "astro";
import { getShowcase } from "../../../lib/showcase";
import { showcaseOg } from "../../../lib/og/showcase";
import { imageCache, jpegResponse } from "../../../lib/og/cache";

// Share image for one showcase preview, drawn on request from its R2 info + preview.jpg (no files to commit).
// Re-rendered when the folder changes in R2 (createdAt) or the server restarts.
export const prerender = false;

const cached = imageCache();

export const GET: APIRoute = async ({ params }) => {
  const p = await getShowcase(params.slug ?? "");
  if (!p) return new Response("Not found", { status: 404 });
  try {
    return jpegResponse(await cached(p.slug, `${p.createdAt}|${p.hasPoster}|${p.name}`, () => showcaseOg(p)));
  } catch (err) {
    console.error("showcase og:", err);
    return new Response("Unavailable", { status: 503 });
  }
};
