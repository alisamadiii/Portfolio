import type { Place } from "./google/place";
import { domainOf } from "./links";

/**
 * Markdown brief of a Google Business Profile for pasting into an AI chat.
 * Only what Google returned: missing fields say so instead of guessing.
 */
export function placeToMarkdown(p: Place, opts: { capturedAt: number; sourceUrl?: string }): string {
  const NONE = "Not listed on the profile";
  const L: string[] = [];
  const line = (label: string, value: string | number | null | undefined) =>
    L.push(`- **${label}:** ${value == null || value === "" ? NONE : value}`);

  L.push(`# ${p.name}: Google Business Profile`);
  L.push("");
  L.push(
    `Data read from Google Maps on ${new Date(opts.capturedAt).toLocaleString("en-US")}. Everything below is exactly what the public profile shows; treat "${NONE}" as unknown, not as "no".`
  );
  L.push("");

  L.push("## Basics");
  line("Business name", p.name);
  line("Primary category", p.categories[0]);
  line("Address", p.address);
  line("Phone", p.phone ? `${p.phone}${p.phoneE164 ? ` (${p.phoneE164})` : ""}` : null);
  line("Website", p.website);
  line("Rating", p.rating != null ? `${p.rating} out of 5` : null);
  line("Number of Google reviews", p.reviewCount?.toLocaleString("en-US"));
  line("Profile status", p.claimed ? "Claimed (managed by the owner)" : "Unclaimed");
  line("Coordinates", p.lat != null ? `${p.lat}, ${p.lng}` : null);
  L.push("");

  L.push(`## Categories (${p.categories.length})`);
  if (p.categories.length) p.categories.forEach((c, i) => L.push(`- ${c}${i === 0 ? " (primary)" : ""}`));
  else L.push(`- ${NONE}`);
  L.push("");

  L.push("## Services");
  if (p.services?.length) {
    for (const g of p.services) {
      L.push(`### ${g.category}`);
      g.services.forEach((s) => L.push(`- ${s}`));
    }
  } else {
    L.push(`- ${NONE} (Google only shares services with signed-in browsers; the profile may still have some)`);
  }
  L.push("");

  L.push("## Hours");
  if (p.hours?.length) p.hours.forEach((h) => L.push(`- ${h.day}: ${h.text}`));
  else L.push(`- ${NONE}`);
  L.push("");

  L.push("## Attributes");
  if (p.attributes?.length) {
    for (const g of p.attributes) L.push(`- **${g.label}:** ${g.items.join(", ")}`);
  } else {
    L.push(`- ${NONE}`);
  }
  L.push("");

  L.push("## IDs and links");
  line("Place ID", p.placeId);
  line("CID", p.cid);
  line("Knowledge Graph ID", p.kgId);
  line("Business Profile ID", p.profileId);
  line("Google Maps link", p.cid ? `https://www.google.com/maps?cid=${p.cid}` : null);
  line("Reviews link", p.placeId ? `https://search.google.com/local/reviews?placeid=${p.placeId}` : null);
  line("Write-a-review link", p.placeId ? `https://search.google.com/local/writereview?placeid=${p.placeId}` : null);
  line("Website domain", domainOf(p.website));

  return L.join("\n").trim() + "\n";
}
