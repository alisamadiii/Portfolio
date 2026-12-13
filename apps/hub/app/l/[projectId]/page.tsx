import { notFound, permanentRedirect } from "next/navigation";

import { loyaltySite, queryString } from "@/lib/loyalty-slug";

// The old sign-up link /l/<projectId> (printed QR codes, embeds): on to the
// business's page at /<slug>.
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const site = await loyaltySite((await params).projectId);
  if (!site) notFound();
  permanentRedirect(`/${site.slug}${queryString(await searchParams)}`);
}
