import { getMedia, type ShowcaseProject } from "../showcase";
import { INDEX_POSTER, POSTER, showcaseCard, showcaseIndexCard } from "./cards";
import { imageData, renderOg } from "./render";

// Share cards for /showcase and each preview, built from the business info and preview.jpg in R2.

const poster = async (p: ShowcaseProject, w: number, h: number) => {
  if (!p.hasPoster) return null;
  const res = await getMedia(p.slug, "preview.jpg", {});
  if (!res?.ok) {
    await res?.body?.cancel();
    return null;
  }
  return imageData(Buffer.from(await res.arrayBuffer()), w, h);
};

export const showcaseOg = async (p: ShowcaseProject) =>
  renderOg(
    showcaseCard({
      name: p.name,
      meta: [p.category, p.city].filter(Boolean).join(" · "),
      rating: p.rating,
      reviewCount: p.reviewCount,
      path: `/showcase/${p.path}`,
      poster: await poster(p, POSTER.w, POSTER.h),
    }),
    "jpg",
  );

/** The three newest previews that have a poster. */
export const showcaseIndexOg = async (list: ShowcaseProject[]) => {
  const posters = (await Promise.all(list.filter((p) => p.hasPoster).slice(0, 3).map((p) => poster(p, INDEX_POSTER.w, INDEX_POSTER.h)))).filter((s): s is string => !!s);
  return renderOg(showcaseIndexCard(posters, "/showcase"), "jpg");
};
