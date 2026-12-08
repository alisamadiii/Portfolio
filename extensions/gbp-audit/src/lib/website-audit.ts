import type { Place } from "./google/place";

export type CheckStatus = "pass" | "warn" | "fail" | "info";
export type Check = { id: string; group: string; label: string; status: CheckStatus; detail: string };

const digits = (s: string) => s.replace(/\D/g, "");
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

type JsonLd = Record<string, unknown>;

/** Every JSON-LD node in the page, flattening @graph and arrays. */
export function jsonLdNodes(doc: Document): JsonLd[] {
  const out: JsonLd[] = [];
  const visit = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === "object") {
      const o = v as JsonLd;
      out.push(o);
      if (o["@graph"]) visit(o["@graph"]);
    }
  };
  doc.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try {
      visit(JSON.parse(s.textContent ?? ""));
    } catch {
      /* invalid JSON-LD is reported by the schema check */
    }
  });
  return out;
}

const LOCAL_TYPES = /LocalBusiness|Dentist|Physician|MedicalBusiness|MedicalClinic|Restaurant|Store|Plumber|Electrician|RoofingContractor|HomeAndConstructionBusiness|HVACBusiness|LegalService|Attorney|AutoRepair|HealthAndBeautyBusiness|BeautySalon|HairSalon|DaySpa|ProfessionalService|FoodEstablishment|LodgingBusiness|Hotel|AutomotiveBusiness|FinancialService|RealEstateAgent|EmergencyService|SportsActivityLocation|ChildCare|DryCleaningOrLaundry|EntertainmentBusiness|GeneralContractor|HousePainter|Locksmith|MovingCompany|PestControl|VeterinaryCare|Organization/;

function types(n: JsonLd): string[] {
  const t = n["@type"];
  return (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === "string");
}

export type WebsiteInput = {
  requestedUrl: string;
  finalUrl: string;
  status: number;
  html: string;
  robotsOk: boolean | null;
  sitemapOk: boolean | null;
};

export function auditWebsite(input: WebsiteInput, place: Place): Check[] {
  const doc = new DOMParser().parseFromString(input.html, "text/html");
  const text = doc.body?.textContent ?? "";
  const checks: Check[] = [];
  const add = (group: string, id: string, label: string, status: CheckStatus, detail: string) =>
    checks.push({ id, group, label, status, detail });

  // Basics
  add("Basics", "status", "Page loads", input.status >= 200 && input.status < 400 ? "pass" : "fail", `HTTP ${input.status || "error"}`);
  add("Basics", "https", "HTTPS", input.finalUrl.startsWith("https://") ? "pass" : "fail", input.finalUrl);
  if (new URL(input.finalUrl).origin !== new URL(input.requestedUrl).origin)
    add("Basics", "redirect", "Profile link redirects", "warn", `${input.requestedUrl} → ${input.finalUrl}. Point the profile straight at the final URL.`);
  const viewport = doc.querySelector('meta[name="viewport"]')?.getAttribute("content");
  add("Basics", "viewport", "Mobile viewport", viewport ? "pass" : "fail", viewport ?? "No viewport meta tag: the site won't scale on phones.");
  const lang = doc.documentElement.getAttribute("lang");
  add("Basics", "lang", "Page language", lang ? "pass" : "warn", lang ?? "No lang attribute on <html>.");

  // On-page SEO
  const title = doc.querySelector("title")?.textContent?.trim() ?? "";
  add("On-page SEO", "title", "Title tag", !title ? "fail" : title.length > 65 || title.length < 20 ? "warn" : "pass", title ? `${title} (${title.length} characters, aim for 30–60)` : "Missing.");
  const desc = doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? "";
  add("On-page SEO", "description", "Meta description", !desc ? "fail" : desc.length > 160 || desc.length < 70 ? "warn" : "pass", desc ? `${desc} (${desc.length} characters, aim for 120–155)` : "Missing.");
  const h1s = [...doc.querySelectorAll("h1")].map((h) => h.textContent?.trim() ?? "").filter(Boolean);
  add("On-page SEO", "h1", "H1 heading", h1s.length === 1 ? "pass" : h1s.length === 0 ? "fail" : "warn", h1s.length ? h1s.map((h) => `“${h}”`).join(", ") : "No H1 on the homepage.");
  const primary = place.categories[0];
  if (primary) {
    const inTitle = norm(title).includes(norm(primary));
    const inH1 = h1s.some((h) => norm(h).includes(norm(primary)));
    add("On-page SEO", "category", "Primary category on the page", inTitle || inH1 ? "pass" : "warn", inTitle || inH1 ? `“${primary}” appears in the ${inTitle ? "title" : "H1"}.` : `“${primary}” is not in the title or H1.`);
  }
  const city = place.addressLines[1]?.split(",")[0]?.trim();
  if (city) {
    const has = norm(title).includes(norm(city)) || h1s.some((h) => norm(h).includes(norm(city)));
    add("On-page SEO", "city", "City in title or H1", has ? "pass" : "warn", has ? `“${city}” found.` : `“${city}” is not in the title or H1.`);
  }
  const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute("href");
  add("On-page SEO", "canonical", "Canonical URL", canonical ? "pass" : "warn", canonical ?? "No canonical link.");
  const robotsMeta = doc.querySelector('meta[name="robots"]')?.getAttribute("content") ?? "";
  add("On-page SEO", "noindex", "Indexable", /noindex/i.test(robotsMeta) ? "fail" : "pass", /noindex/i.test(robotsMeta) ? `robots meta says “${robotsMeta}”.` : "No noindex.");
  if (input.robotsOk !== null) add("On-page SEO", "robots", "robots.txt", input.robotsOk ? "pass" : "warn", input.robotsOk ? "Found." : "Not found.");
  if (input.sitemapOk !== null) add("On-page SEO", "sitemap", "sitemap.xml", input.sitemapOk ? "pass" : "warn", input.sitemapOk ? "Found." : "Not found at /sitemap.xml.");

  // NAP consistency with the profile
  const nameOk = norm(text).includes(norm(place.name)) || norm(title).includes(norm(place.name));
  add("Matches the profile", "name", "Business name", nameOk ? "pass" : "warn", nameOk ? place.name : `“${place.name}” not found on the homepage.`);
  if (place.phoneE164) {
    const want = digits(place.phoneE164).slice(-10);
    const telLinks = [...doc.querySelectorAll('a[href^="tel:"]')].map((a) => digits(a.getAttribute("href") ?? ""));
    const inText = digits(text).includes(want);
    const inTel = telLinks.some((t) => t.endsWith(want));
    add("Matches the profile", "phone", "Phone number", inText || inTel ? "pass" : "fail", inText || inTel ? `${place.phone} found${inTel ? " (tap-to-call link)" : ""}.` : `${place.phone} not found on the homepage.`);
    add("Matches the profile", "tel", "Tap-to-call link", telLinks.length ? (inTel ? "pass" : "warn") : "fail", telLinks.length ? (inTel ? "Links to the profile's number." : "tel: link uses a different number.") : "No tel: link.");
  }
  if (place.addressLines[0]) {
    const street = place.addressLines[0].split(/\s+/).slice(0, 2).join(" ");
    const ok = norm(text).includes(norm(street));
    add("Matches the profile", "address", "Street address", ok ? "pass" : "warn", ok ? place.addressLines[0] : `“${place.addressLines[0]}” not found on the homepage.`);
  }

  // Structured data
  const nodes = jsonLdNodes(doc);
  const local = nodes.find((n) => types(n).some((t) => LOCAL_TYPES.test(t)));
  add("Structured data", "schema", "LocalBusiness schema", local ? "pass" : "fail", local ? `@type ${types(local).join(", ")}` : nodes.length ? `JSON-LD found (${nodes.map((n) => types(n).join("/")).filter(Boolean).join(", ")}) but no business type.` : "No JSON-LD.");
  if (local) {
    const tel = typeof local.telephone === "string" ? digits(local.telephone) : "";
    if (place.phoneE164)
      add("Structured data", "schema-phone", "Schema phone matches", tel && tel.endsWith(digits(place.phoneE164).slice(-10)) ? "pass" : "warn", tel ? String(local.telephone) : "No telephone in schema.");
    add("Structured data", "schema-address", "Schema address", local.address ? "pass" : "warn", local.address ? "Present." : "No address in schema.");
  }

  // Tracking
  const html = input.html;
  const ga = /gtag\/js\?id=G-|googletagmanager\.com\/gtm\.js|G-[A-Z0-9]{6,}/.test(html);
  add("Tracking", "analytics", "Google Analytics / Tag Manager", ga ? "pass" : "warn", ga ? "Detected." : "No GA4 or GTM tag found in the HTML.");
  const gsc = doc.querySelector('meta[name="google-site-verification"]');
  add("Tracking", "gsc", "Search Console meta tag", gsc ? "pass" : "info", gsc ? "Found." : "Not in HTML (may be verified by DNS).");
  const mapEmbed = /google\.com\/maps\/embed|maps\.googleapis\.com/.test(html);
  add("Tracking", "map", "Google Map embed", mapEmbed ? "pass" : "info", mapEmbed ? "Found." : "No embedded Google Map.");

  return checks;
}

export function score(checks: Check[]): number {
  const graded = checks.filter((c) => c.status !== "info");
  const pts = graded.reduce((s, c) => s + (c.status === "pass" ? 1 : c.status === "warn" ? 0.5 : 0), 0);
  return graded.length ? Math.round((pts / graded.length) * 100) : 0;
}
