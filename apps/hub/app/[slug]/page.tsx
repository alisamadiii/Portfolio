import type { Metadata, Viewport } from "next";
import { notFound, permanentRedirect } from "next/navigation";

import { iosTheme, iosThemeColor } from "@/components/loyalty/public/ios-theme";
import { loyaltySite, queryString } from "@/lib/loyalty-slug";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.alisamadii.com").replace(/\/$/, "");

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

// The hosted rewards sign-up page (the counter QR): /<project slug>, e.g.
// /bunnys-donut-shop. The same loyalty-widget.js as on the client's website,
// full page: sign up → Add to Apple Wallet → Added. Hub pages always win over
// a slug (RESERVED_SLUGS in @workspace/trpc/lib/project-slug-shared).
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await loyaltySite((await params).slug);
  if (!site) return { title: { absolute: "Rewards card" }, robots: { index: false, follow: false } };
  const image = { url: site.imageUrl, width: 1200, height: 630, alt: site.title };
  return {
    title: { absolute: site.title },
    description: site.description,
    alternates: { canonical: `/${site.slug}` },
    robots: { index: false, follow: false },
    openGraph: { type: "website", url: site.url, siteName: site.businessName, title: site.title, description: site.description, images: [image] },
    twitter: { card: "summary_large_image", title: site.title, description: site.description, images: [image] },
  };
}

// The browser bar takes the page's color, light or dark.
export async function generateViewport({ params }: Props): Promise<Viewport> {
  const site = await loyaltySite((await params).slug).catch(() => null);
  return { themeColor: iosThemeColor(site?.theme ?? "auto") };
}

export default async function Page({ params, searchParams }: Props) {
  const { slug } = await params;
  const site = await loyaltySite(slug);
  if (!site) notFound();
  // A name from before a rename (or odd casing): on to the current one.
  if (site.slug !== slug) permanentRedirect(`/${site.slug}${queryString(await searchParams)}`);
  return (
    // The theme class paints the page before the widget loads (no white flash in dark).
    <main className={`min-h-dvh ${iosTheme(site.theme)}`}>
      <div data-ah-loyalty />
      <script src={`${API_URL}/loyalty-widget.js`} data-key={site.projectId} data-mode="page" async />
    </main>
  );
}
