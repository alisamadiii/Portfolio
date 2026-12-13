import type { Metadata, Viewport } from "next";

import { iosThemeColor } from "@/components/loyalty/public/ios-theme";
import { MemberCardPage } from "@/components/loyalty/public/member-card-page";
import { loyaltySite } from "@/lib/loyalty-slug";

type Props = { params: Promise<{ slug: string; token: string }> };

// One customer's rewards card: /<project slug>/card/<token>. Stamps, the code
// staff scan, and the Apple / Google Wallet buttons. The signed token in the
// link is the permission; a slug that isn't the card's business (a rename) is
// corrected in the address bar by the page itself.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await loyaltySite((await params).slug).catch(() => null);
  const image = site ? [{ url: site.imageUrl, width: 1200, height: 630, alt: site.title }] : undefined;
  return {
    title: { absolute: "Your rewards card" },
    robots: { index: false, follow: false },
    // The business's share image; never anything about the member.
    ...(site ? { openGraph: { type: "website", siteName: site.businessName, title: "Your rewards card", images: image }, twitter: { card: "summary_large_image", title: "Your rewards card", images: image } } : {}),
  };
}

export async function generateViewport({ params }: Props): Promise<Viewport> {
  const site = await loyaltySite((await params).slug).catch(() => null);
  return { themeColor: iosThemeColor(site?.theme ?? "auto") };
}

export default async function Page({ params }: Props) {
  const { slug, token } = await params;
  return <MemberCardPage token={token} slug={slug} />;
}
