import type { Place } from "./google/place";

export type AuditLink = { id: string; label: string; help: string; href: string | null };
export type LinkGroup = { id: string; title: string; links: AuditLink[] };

const enc = encodeURIComponent;

/** "https://www.904dentalcare.com/" → "904dentalcare.com". */
export function domainOf(website: string | null): string | null {
  if (!website) return null;
  try {
    return new URL(website).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

const g = "https://www.google.com";

export function buildLinkGroups(p: Place): LinkGroup[] {
  const domain = domainOf(p.website);
  const ll = p.lat != null && p.lng != null ? `${p.lat},${p.lng}` : null;
  const primary = p.categories[0] ?? null;
  const kg = p.kgId;
  const link = (id: string, label: string, help: string, href: string | null): AuditLink => ({ id, label, help, href });

  return [
    {
      id: "google",
      title: "Google Maps links",
      links: [
        link("reviews", "Review list", "All Google reviews in one list.", p.placeId && `https://search.google.com/local/reviews?placeid=${p.placeId}`),
        link("review-request", "Review request link", "Send to customers: opens the write-a-review box.", p.placeId && `https://search.google.com/local/writereview?placeid=${p.placeId}`),
        link("kp", "Knowledge panel", "The business panel in Google Search.", kg && `${g}/search?kgmid=${kg}`),
        link("posts", "Posts", "Updates the owner has published.", kg && `${g}/search?kgmid=${kg}&uact=5#lpstate=pid:-1`),
        link("qa", "Questions and answers", "Q&A on the profile.", kg && `${g}/search?kgmid=${kg}&uact=5#lpqa=d,2`),
        link("products", "Products", "Products listed on the profile.", kg && `${g}/search?kgmid=${kg}#lpc=lpc`),
        link("same-address", "Other profiles at this address", "Spot duplicate or competing listings at the same address.", p.address && `${g}/maps/place/${enc(p.address)}`),
        link("same-domain", "Profiles with this website", "Other listings that use the same domain.", domain && `${g}/search?q=${enc(`"${domain}"`)}&tbm=lcl`),
        link("by-place-id", "Maps link by Place ID", "Stable link that survives name changes.", p.placeId && `${g}/maps/place/?q=place_id:${p.placeId}`),
        link("by-cid", "Maps link by CID", "Link by Google's customer id.", p.cid && `${g}/maps?cid=${p.cid}`),
      ],
    },
    {
      id: "directories",
      title: "Other maps and directories",
      links: [
        link("apple", "Apple Maps listing", "The business on Apple Maps.", ll && `https://maps.apple.com/?q=${enc(p.name)}&near=${ll}`),
        link("apple-dir", "Apple Maps directions", "Driving directions on Apple Maps.", p.address && `https://maps.apple.com/?daddr=${enc(p.address)}`),
        link("apple-comp", "Apple Maps competitors", "Same category nearby on Apple Maps.", ll && primary && `https://maps.apple.com/?q=${enc(primary)}&near=${ll}`),
        link("bing", "Bing Maps listing", "The business on Bing Maps.", ll && `https://www.bing.com/maps?q=${enc(p.name)}&cp=${p.lat}~${p.lng}`),
        link("bing-dir", "Bing Maps directions", "Driving directions on Bing Maps.", p.address && `https://www.bing.com/maps/directions?rtp=~adr.${enc(p.address)}`),
        link("bing-comp", "Bing Maps competitors", "Same category nearby on Bing Maps.", ll && primary && `https://www.bing.com/maps?q=${enc(primary)}&cp=${p.lat}~${p.lng}`),
        link("here", "HERE WeGo", "The location on HERE maps.", ll && `https://wego.here.com/?map=${ll},17,normal`),
        link("facebook", "Facebook places", "Search Facebook pages for the name.", `https://www.facebook.com/search/places/?q=${enc(p.name)}`),
        link("yelp", "Yelp", "Search Yelp for the name.", `https://www.yelp.com/search?find_desc=${enc(p.name)}${p.address ? `&find_loc=${enc(p.address)}` : ""}`),
      ],
    },
    {
      id: "marketing",
      title: "Marketing intelligence",
      links: [
        link("google-ads", "Google ads they run", "Google Ads Transparency Center for the domain.", domain && `https://adstransparency.google.com/?region=anywhere&domain=${domain}`),
        link("meta-ads", "Facebook and Instagram ads", "Meta Ad Library search for the domain.", domain && `https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=ALL&q=${enc(domain)}`),
        link("trends", "Google Trends for the categories", "Search interest for the first five categories.", p.categories.length ? `https://trends.google.com/trends/explore?geo=US&q=${enc(p.categories.slice(0, 5).join(","))}` : null),
      ],
    },
    {
      id: "website",
      title: "Website analysis",
      links: [
        link("indexed", "Pages indexed by Google", "site: search for the domain.", domain && `${g}/search?q=${enc(`site:${domain}`)}`),
        link("indexed-week", "Indexed in the last week", "New or updated pages this week.", domain && `${g}/search?q=${enc(`site:${domain}`)}&as_qdr=w`),
        link("indexed-month", "Indexed in the last month", "New or updated pages this month.", domain && `${g}/search?q=${enc(`site:${domain}`)}&as_qdr=m`),
        link("indexed-6m", "Indexed in the last 6 months", "New or updated pages in 6 months.", domain && `${g}/search?q=${enc(`site:${domain}`)}&as_qdr=m6`),
        link("psi", "PageSpeed Insights", "Google's speed and Core Web Vitals report.", p.website && `https://pagespeed.web.dev/analysis?url=${enc(p.website)}`),
        link("rich-results", "Structured data test", "Google's Rich Results test for the homepage.", p.website && `https://search.google.com/test/rich-results?url=${enc(p.website)}`),
      ],
    },
    {
      id: "seo",
      title: "SEO and technical",
      links: [
        link("robots", "robots.txt", "Crawl rules.", domain && `https://${domain}/robots.txt`),
        link("sitemap", "sitemap.xml", "Pages the site submits to Google.", domain && `https://${domain}/sitemap.xml`),
        link("og", "Open Graph preview", "How links to the site look when shared.", p.website && `https://metatags.io/?url=${enc(p.website)}`),
        link("whois", "Domain lookup", "Registrar, owner and dates.", domain && `https://whois.domaintools.com/${domain}`),
        link("builtwith", "Technology used", "Site builder, analytics and plugins.", domain && `https://builtwith.com/${domain}`),
        link("wayback", "Website history", "Old versions on the Wayback Machine.", domain && `https://web.archive.org/web/*/${domain}`),
        link("mentions", "Mentions on other sites", "Pages elsewhere that mention the domain.", domain && `${g}/search?q=${enc(`-site:${domain} "${domain}"`)}`),
        link("backlinko", "SEO checker", "Backlinko's on-page SEO check.", domain && `https://tools.backlinko.com/seo-checker?q=${enc(domain)}`),
      ],
    },
  ];
}
