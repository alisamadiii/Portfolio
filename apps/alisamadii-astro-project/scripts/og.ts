// Writes every share image (Open Graph, 1200x630 PNG) into public/og/:
//   public/og/<page>.png            one per Layout `page` key (seo.pages, post-*, doc-*)
// Showcase cards are not files: they're drawn on request from R2 (src/pages/showcase/og/).
// Run `npm run og` after adding a page, post or guide, then commit public/og/.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import site from "_site.json";
import { docIcons, GROUPS } from "../src/data/docs-meta";
import { coverCard, pageCard, partnersCard, THEMES, type PageCard } from "../src/lib/og/cards";
import { imageData, renderOg } from "../src/lib/og/render";

const OUT = "public/og";
const pages = site.seo.pages as Record<string, { title: string; description: string; path?: string }>;
const brandless = (t: string) => t.split(" | ")[0]!.split(" · ")[0]!.trim();
/** First sentence, or the whole line when it's short enough for two lines on the card. */
const short = (s: string, max = 96) => {
  if (s.length <= max) return s;
  const first = s.match(/^.*?[.!?](\s|$)/)?.[0]?.trim();
  return first && first.length <= max ? first : `${s.slice(0, max).replace(/\s+\S*$/, "")}...`;
};
const photo = async (file: string) => imageData(await readFile(file), 340, 426);

const I = {
  bug: "M12 8a4 4 0 0 1 4 4v3a4 4 0 0 1-8 0v-3a4 4 0 0 1 4-4zM12 8V5M8 12H4M20 12h-4",
  hammer: "M14 6l4 4-9 9H5v-4zM16 4l4 4",
  fork: "M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2-3 5s1 4 3 4v9",
  scissors: "M6 6a3 3 0 1 0 0-.01M6 18a3 3 0 1 0 0-.01M8.5 7.5L20 18M8.5 16.5L20 6",
  code: "M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14",
  layout: "M4 4h16v16H4zM4 9h16M9 9v11",
  pen: "M12 19l7-7 3 3-7 7zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18zM2 2l7.6 7.6M11 9a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5",
  pulse: "M3 12h4l3-8 4 16 3-8h4",
  terminal: "M4 5h16v14H4zM8 10l3 2-3 2M13 15h3",
  phone: "M7 2.5h10v19H7zM11 18.5h2",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",
  bag: "M5 8h14l-1.2 12H6.2L5 8zM9 8V6.5a3 3 0 0 1 6 0V8",
  mail: "M3 5h18v14H3zM3.5 6.5l8.5 6 8.5-6",
  pin: "M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  book: "M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-6a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h7z",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  file: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5",
  star: "M12 2.5l2.9 6.1 6.6.7-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5-4.9-4.5 6.6-.7z",
};

// Hand-written card copy per page. Pages missing here get a card from their seo title + description.
type Copy = Omit<PageCard, "key" | "path" | "photo"> & {
  photo?: string;
  /** full-bleed background photo with the copy on top (journal entries) */
  cover?: string | { file: string; crop: { left: number; top: number; width: number; height: number }; blur: number };
};
const COPY: Record<string, Copy> = {
  home: { eyebrow: "Jacksonville web design agency", title: "Custom websites for small businesses.", sub: "Fast, easy to edit, and 100% yours. Based in Jacksonville, FL." },
  services: { eyebrow: "Services", title: "Design, build, SEO and care under one roof", sub: "Websites, stores, apps and the work that keeps them running." },
  pricing: { eyebrow: "Pricing", title: "How website pricing works", sub: "Every project gets a written quote before any work starts." },
  work: { eyebrow: "Our work", title: "Real websites for real clients", sub: "Restaurants, shops, nonprofits and service businesses." },
  about: { eyebrow: "About", title: "A small studio that builds every site by hand", sub: "Based in Jacksonville, FL.", photo: "src/assets/about/ali-samadi.jpg" },
  contact: { eyebrow: "Contact", title: "Book a free 20-minute call", sub: "Talk through your project. No pressure, no pitch deck.", icon: I.calendar },
  "pest-control": { eyebrow: "Pest control", title: "Websites for pest control companies", sub: "Built to turn a search into a booked inspection.", icon: I.bug, theme: THEMES.pest() },
  handyman: { eyebrow: "Handyman", title: "Websites for handyman businesses", sub: "Show the work, list the jobs, make it easy to call.", icon: I.hammer, theme: THEMES.handy() },
  restaurants: { eyebrow: "Restaurants", title: "Websites for restaurants", sub: "Menu, hours and ordering, right where hungry people look.", icon: I.fork, theme: THEMES.food() },
  barbershops: { eyebrow: "Barbershops", title: "Websites for barbershops", sub: "Your cuts, your barbers, your booking link.", icon: I.scissors, theme: THEMES.barber() },
  "free-preview": { eyebrow: "Free preview", title: "See your new website before you decide", sub: "We design a preview for your business, free.", icon: I.eye },
  app: { eyebrow: "Client Hub for iPhone", title: "Stamp cards and reviews, in your pocket", sub: "Only for Client Hub clients, by invite.", icon: I.phone },
  ecommerce: { eyebrow: "Online stores", title: "E-commerce website development", sub: "A store that looks like your brand, not a template.", icon: I.bag },
  newsletter: { eyebrow: "Newsletter", title: "A managed newsletter for your business", sub: "We set it up and send it. You stay in touch with customers.", icon: I.mail },
  blog: { eyebrow: "Blog", title: "Plain-English notes on websites", sub: "Speed, domains, design and what actually matters." },
  "post-google-review-management-tool": { eyebrow: "Blog", title: "A Google review tool that replies for you", photo: "public/blog/javably-reviews-inbox.webp" },
  "post-how-much-does-a-website-cost-jacksonville": { eyebrow: "Blog", title: "How Much Does a Website Cost in Jacksonville? (2026)", photo: "public/blog/jax-cost-hero.webp" },
  "post-hazara": { eyebrow: "Case study", title: "How to fix a slow website", sub: "One image did most of it: 19.9s down to about 2s.", mark: "19.9s" },
  docs: { eyebrow: "Docs", title: "How everything works", sub: "Guides for the Client Hub, our process and ownership.", icon: I.book, theme: THEMES.sand() },
  "service-web-development": { eyebrow: "Services", title: "Web design for small businesses", sub: "Hand-built, fast, and easy for you to edit.", icon: I.code },
  "service-ui-ux-design": { eyebrow: "Services", title: "UI/UX design for websites and apps", sub: "Layouts that make the next step obvious.", icon: I.layout },
  "service-brand-identity": { eyebrow: "Services", title: "Brand identity and logo design", sub: "A logo, colors and type that feel like you.", icon: I.pen },
  "service-seo-aeo": { eyebrow: "Services", title: "Technical SEO and AEO setup", sub: "So Google and AI answers understand your business.", icon: I.search },
  "service-website-management": { eyebrow: "Services", title: "Website management and hosting", sub: "Updates, fixes and monitoring, handled.", icon: I.pulse },
  "service-custom-software": { eyebrow: "Services", title: "Software development", sub: "Tools built around how you already work.", icon: I.terminal },
  "service-website-redesign": { eyebrow: "Services", title: "Website redesign", sub: "Your current site rebuilt, on the same domain.", icon: I.code },
  "service-application-development": { eyebrow: "Services", title: "Application development", sub: "Client portals, booking tools and dashboards.", icon: I.terminal },
  "service-business-process-automation": { eyebrow: "Services", title: "Business process automation", sub: "Software that does the work your team repeats.", icon: I.terminal },
  "service-ios-apps": { eyebrow: "Services · Add-on", title: "iPhone app development", sub: "A native iPhone app to go with your website.", icon: I.phone },
  privacy: { eyebrow: "Legal", title: "Privacy Policy", sub: "What we collect, why, and what you control.", icon: I.shield, theme: THEMES.sand() },
  terms: { eyebrow: "Legal", title: "Terms of Service", sub: "The plain rules for working together.", icon: I.file, theme: THEMES.sand() },
  "not-found": { eyebrow: "Error", title: "This page wandered off", sub: "Everything else is still right where you left it.", mark: "404" },
  journal: { eyebrow: "Journal", title: "Client builds, start to launch", sub: "The real story behind each website we ship." },
  "journal-jax": { eyebrow: "Journal #01", title: "Jax Auto Lab", sub: "An auto shop’s new website, from first call to launch.", cover: "src/assets/journal/jax-auto-lab/cover.jpg" },
  "journal-bunnys": { eyebrow: "Journal #02", title: "Bunny’s Donut Shop", sub: "A donut shop’s new website, from first call to launch.", cover: "src/assets/journal/bunnys-donut-shop/cover.jpg" },
  // the journal cover is a title graphic, so this card uses the classroom photo from the site's hero, blurred
  // until the hero headline is gone
  "journal-empowerher": { eyebrow: "Journal #03", title: "EmpowerHer Initiative", sub: "A nonprofit’s new website, from first call to launch.", cover: { file: "src/assets/work/empowerher-initiative.png", crop: { left: 0, top: 70, width: 1440, height: 756 }, blur: 26 } },
  review: { eyebrow: "Reviews", title: "Leave us a review", sub: "Thank you for trusting us with your website.", icon: I.star, theme: THEMES.sand() },
};
const SPECIAL = new Set(["partners", "showcase", "showcase-item"]);

const frontmatter = (md: string) => {
  const fm = md.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
  const get = (k: string) => fm.match(new RegExp(`^${k}:\\s*(.*)$`, "m"))?.[1]?.trim().replace(/^["']|["']$/g, "");
  return { title: get("title") ?? "", description: get("description") ?? "", heroImage: get("heroImage"), icon: get("icon"), draft: get("draft") === "true" };
};
const markdown = async (dir: string): Promise<{ id: string; md: string }[]> => {
  const out: { id: string; md: string }[] = [];
  for (const e of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (!e.isFile() || !e.name.endsWith(".md")) continue;
    const full = join(e.parentPath, e.name);
    out.push({ id: full.slice(dir.length + 1, -3), md: await readFile(full, "utf8") });
  }
  return out;
};

const coverBytes = async (cover: NonNullable<Copy["cover"]>) =>
  typeof cover === "string" ? readFile(cover) : sharp(await readFile(cover.file)).extract(cover.crop).blur(cover.blur).toBuffer();

const cards: { file: string; render: () => Promise<Buffer> }[] = [];
const page = (key: string, path: string, { cover, ...copy }: Copy) =>
  cards.push({
    file: `${key}.png`,
    render: async () =>
      cover
        ? renderOg(coverCard({ ...copy, path, cover: await imageData(await coverBytes(cover), 1200, 630) }))
        : renderOg(pageCard({ key, path, ...copy, photo: copy.photo ? await photo(copy.photo) : undefined })),
  });

for (const [key, meta] of Object.entries(pages)) {
  if (SPECIAL.has(key)) continue;
  const copy = COPY[key];
  if (!copy) console.warn(`og: no card copy for "${key}", using its seo title`);
  page(key, meta.path || "/", copy ?? { eyebrow: brandless(meta.title), title: brandless(meta.title), sub: short(meta.description) });
}
cards.push({ file: "partners.png", render: async () => renderOg(partnersCard(pages.partners?.path ?? "/partners")) });

for (const { id, md } of await markdown("src/content/blog")) {
  const f = frontmatter(md);
  // COPY can override a post's card (e.g. when the hero is a thumbnail that already carries its own headline).
  page(`post-${id}`, `/blog/${id}`, COPY[`post-${id}`] ?? { eyebrow: "Blog", title: f.title, photo: f.heroImage ? join("public", f.heroImage) : undefined });
}
for (const { id, md } of await markdown("src/content/docs")) {
  const f = frontmatter(md);
  if (f.draft) continue;
  const group = id.split("/")[0]!;
  page(`doc-${id.replace(/\//g, "-")}`, `/docs/${id}`, {
    eyebrow: `Docs · ${GROUPS[group]?.label ?? group}`,
    title: f.title,
    sub: short(f.description),
    icon: docIcons[f.icon ?? "start"] ?? docIcons.start,
    theme: THEMES.sand(),
  });
}

await mkdir(OUT, { recursive: true });
for (const c of cards) await writeFile(join(OUT, c.file), await c.render());
console.log(`og: ${cards.length} page cards`);

