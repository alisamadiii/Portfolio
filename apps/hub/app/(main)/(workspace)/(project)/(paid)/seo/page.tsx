import type { Metadata } from "next";

import { SeoGuidePage } from "@/components/seo/seo-guide";

export const metadata: Metadata = { title: "Local SEO" };

// The SEO guide (a sheet on Local Rank until 2026-12-13): the sidebar's Local SEO row.
export default function Page() {
  return <SeoGuidePage />;
}
