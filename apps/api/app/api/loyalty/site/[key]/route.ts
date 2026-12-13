import { NextResponse } from "next/server";

import { loyaltyShare, resolveLoyaltySlug } from "@workspace/trpc/lib/loyalty/site";

// GET: which project a hub URL name is (/<slug> on the hub, which has no
// database), plus the title, description and image for the link preview.
// `key` is a slug, a slug from before a rename, or a project id (old /l/<id>
// links); `slug` in the answer is always the current one. Public: it holds
// nothing the sign-up page doesn't show. `theme` lets the page paint its
// background before the widget loads.

export async function GET(_req: Request, { params }: { params: Promise<{ key: string }> }) {
  const site = await resolveLoyaltySlug(decodeURIComponent((await params).key));
  const share = site ? await loyaltyShare(site.projectId) : null;
  if (!share) return NextResponse.json({ error: "Unknown business" }, { status: 404 });
  return NextResponse.json({
    projectId: share.projectId,
    slug: share.slug,
    title: share.title,
    description: share.description,
    businessName: share.form.businessName,
    url: share.url,
    imageUrl: share.imageUrl,
    theme: share.form.theme,
  });
}
