import { seo, site } from "./site";

const url = seo.site.url;
const id = (frag: string) => `${url}/#${frag}`;

export const ldJson = (node: object) =>
  JSON.stringify({ "@context": "https://schema.org", ...node }).replace(/</g, "\\u003c");

/** The agency. Address and hours are only added once they are filled in _site.json. */
export const businessSchema = () => {
  const a = site.address;
  return {
    "@type": "ProfessionalService",
    "@id": id("business"),
    name: site.name,
    legalName: site.legalName,
    url,
    telephone: site.tel.replace("tel:", ""),
    email: site.email,
    logo: new URL(seo.site.logo, url).href,
    image: new URL(seo.site.ogImage, url).href,
    areaServed: site.areaServed.map((a) => ({ "@type": a.type, name: a.name })),
    founder: { "@type": "Person", "@id": id("founder"), name: site.founder, jobTitle: "Founder", url: new URL("/about", url).href },
    knowsAbout: site.knowsAbout,
    sameAs: [...new Set([...seo.site.sameAs, ...site.listings.map((l) => l.href)])],
    ...(a.street
      ? { address: { "@type": "PostalAddress", streetAddress: a.street, addressLocality: a.city, addressRegion: a.region, postalCode: a.zip, addressCountry: a.country } }
      : { address: { "@type": "PostalAddress", addressLocality: a.city, addressRegion: a.region, ...(a.zip ? { postalCode: a.zip } : {}), addressCountry: a.country } }),
    ...(a.mapsUrl ? { hasMap: a.mapsUrl } : {}),
  };
};

export const websiteSchema = () => ({
  "@type": "WebSite",
  "@id": id("website"),
  url,
  name: site.name,
  inLanguage: seo.site.lang,
  publisher: { "@id": id("business") },
});

export const webPageSchema = (p: { url: string; title: string; description: string; image: string; type?: string }) => ({
  "@type": p.type ?? "WebPage",
  "@id": `${p.url}#webpage`,
  url: p.url,
  name: p.title,
  description: p.description,
  primaryImageOfPage: p.image,
  isPartOf: { "@id": id("website") },
  about: { "@id": id("business") },
});

export const faqSchema = (items: { q: string; a: string }[]) => ({
  "@type": "FAQPage",
  mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
});

export const breadcrumbSchema = (crumbs: { name: string; path: string }[]) => ({
  "@type": "BreadcrumbList",
  itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: new URL(c.path, url).href })),
});

/** A service we offer. `area` narrows it to one place (city pages); otherwise it covers everywhere we serve. */
export const serviceSchema = (s: { name: string; description: string; path: string; area?: { type: string; name: string } }) => ({
  "@type": "Service",
  name: s.name,
  description: s.description,
  url: new URL(s.path, url).href,
  provider: { "@id": id("business") },
  areaServed: (s.area ? [s.area] : site.areaServed).map((a) => ({ "@type": a.type, name: a.name })),
});

export const articleSchema = (a: { title: string; description: string; path: string; date?: string; image?: string }) => ({
  "@type": "BlogPosting",
  headline: a.title,
  description: a.description,
  url: new URL(a.path, url).href,
  ...(a.date ? { datePublished: a.date } : {}),
  ...(a.image ? { image: new URL(a.image, url).href } : {}),
  author: { "@type": "Person", "@id": id("founder"), name: site.founder },
  publisher: { "@id": id("business") },
});
