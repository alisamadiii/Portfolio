# alisamadii.com — agency website

Marketing site for **Ali Samadi Agency** (Ali Samadii LLC, Jacksonville, FL): custom websites for local
businesses (pest control, handyman, restaurants, barbershops), with online stores, newsletters and iOS apps
as add-ons. Every project is quoted; the site shows **no prices**.

Stack: **Astro 5** (static pages; `/showcase/*`, `sitemap.xml` and short links `/[slug]` run on demand via `@astrojs/node` standalone), **Tailwind CSS v4** (CSS-first, no config file), **Preact** for a few
interactive islands, self-hosted **Geist / Geist Mono** via `@fontsource-variable`. Self-hosted on **Coolify**: `Dockerfile` (build context = monorepo root, turbo prune `alisamadii-site`) runs `server.mjs` (adds security headers) on port 4321.

## Commands
```bash
npm install
npm run dev       # local dev server
npm run build     # static build into dist/
npm run preview   # serve dist/ (use this, not dev, to judge fonts and page swaps)
```

## File map
| Path | What it holds |
|---|---|
| `_site.json` | **All business facts and SEO.** `variables` (name, phone, email, socials, nav, footer links, rating, links) and `seo` (site URL, share image, and per-page `title` / `description` / `path`). |
| `src/data/site.ts` | Typed re-export of `_site.json` + `navLinks()` (no literals). |
| `src/data/seo.ts` | JSON-LD builders (business, website, page, FAQ, breadcrumb, service, article). |
| `src/data/posts.ts` | Every blog post as a card (slug, date, blurb, cover word/colors), newest first: `/blog` (first = featured), "Keep reading". |
| `src/content/blog/<slug>.md` | **Blog posts** (`/blog/<slug>`, template `src/pages/blog/[...slug].astro`), images in `public/blog/`. Frontmatter: title, description, keyword, publishDate, updatedDate, heroImage(+Alt, Pexels credit). FAQ answers carry inline FAQPage JSON-LD. Add a post = the `.md` + one `posts.ts` card. No prices in posts. Every link in a post opens in a new tab (`blogLinksNewTab` rehype plugin in `astro.config.mjs`; `#` anchors stay); hand-built post pages add `target="_blank" rel="noopener"` themselves. The Hazara case study is its own hand-built page (`hazara-oregon-speed-case-study.astro`). |
| `src/data/projects.ts` | Client websites (name, labels, link, screenshot, colors). One list for Home "Real work" (`featured`), `/work` (filters come from `group`) and the industry case studies (`project("slug")`). |
| `src/components/locations/ClientMap.astro` | Real street map (MapLibre GL + CARTO Positron, tinted with `@theme` tokens, controls styled at the end of `global.css`) with a pin per client that has a `location` in `projects.ts`. Lazy-loaded; used on Home ("Built right here in Jacksonville.") with `projectsIn("Jacksonville")`. Built with the `client-map` skill. |
| `src/content/docs/<group>/*.md` | **Docs guides** (`/docs/<group>/<slug>`), plain Markdown + `<img src="/docs-media/...">` (screenshots in `public/docs-media/`). Frontmatter: `title`, `description`, `order`, `updatedDate`, `icon` (key of `docIcons`), optional `section` (sub-heading like "For restaurants"). Add a guide = drop a `.md` file; the index, sidebar, prev/next, search and sitemap pick it up. Group labels/blurbs in `src/data/docs.ts`; page template `src/pages/docs/[...slug].astro` styles the Markdown with descendant utilities; search dialog `src/components/docs/DocsSearch.astro`. |
| `src/components/ZoomImage.astro` | `<Image>` that opens full screen on click (native `<dialog>`, Esc/backdrop/✕ close, page scroll locked). Props: `src`, `alt`, `class` (frame), `imgClass`, `widths`, `sizes`. Used on the Bunny’s journal "After launch" screenshots. |
| `src/data/journal.ts` | Journal entries (number, photo, tag, date, link), sorted newest first. Feeds `/journal` and the Home "From the journal" section. Each story page is `src/pages/journal/<slug>.astro`. |
| `src/lib/send-form.ts` | **Every form sends through `sendForm(formName, fields, hp)`** to `api.alisamadii.com/api/agency/send`, which emails a@alisamadii.com via useSend (visitor = reply-to; honeypot `_hp`; 5 sends/10 min per IP). Keys `name`/`email`/`phone`/`business`/`message` are read by the api; others become labels. Also `initPartnerRef()` (run in Layout): verified `?ref=CODE` is kept 30 days and sent as `referralCode`. Dev posts to `localhost:3000` (run the api, which sends real email) or set `PUBLIC_FORMS_API`. Production only accepts the `alisamadii.com` origins listed in `packages/trpc/src/lib/allow-origin.ts`. |
| `src/data/reviews.ts` | Google reviews (verbatim, newest first): the no-JS / crawler fallback on Home. Javably's `reviews.js` (loaded in the Layout, `data-id="ali-samadi-agency"`) replaces them with the live reviews and fills every `[data-reviews-rating]` / `[data-reviews-count]` (hero, footer, Home reviews). Keep `rating` in `_site.json` and this list close to the live numbers. |
| `src/data/services.ts` | Copy for the `/services/*` pages (rendered by `src/components/service/ServiceBody.astro`). **A service on the Google Business Profile keeps the exact same name here** (2026-12-26): its `label`, slug, `<title>`, H1 small line (`keyword`), schema name and breadcrumb all say the profile's service name (Web design, Website redesign, UI/UX design, Website management & hosting, Software development, Application development, Business process automation, iPhone app development; E-commerce website development is the bespoke `services/ecommerce-website-development.astro`). Its `seo.pages` description is the profile description, word for word (source: `social-kit/index.html` at the repo root). Rename one = rename both, plus a 301. The Web design page never takes the homepage's "Jacksonville web design" title. |
| `src/data/contact.ts` | Contact-wizard business types + services, and `contactHref()` / `contactFor(pathname)`. **Every link to `/contact` goes through these** so the wizard opens pre-filled (`?type=&need=&note=`). |
| `src/lib/showcase.ts` | `/showcase` data from the private `client-websites` R2 bucket (server only, needs `SHOWCASE_R2_*` env vars in `.env` / the Coolify service). Public URL = folder name without the Place ID (`/showcase/jose-artigas-handyman-services`); old `--<PlaceID>` links 301. |
| `src/pages/showcase/site/[slug]/[...path].ts` | Trial: serves a showcase site's own files for the live laptop/phone iframes (`frame-ancestors 'self'`, noindex, scrollbar hidden, every html/css/js stamped with the © notice + `ASA-…` fingerprint from `fingerprint()`). `_meta.json`/`presentation.html` never served. `src/middleware.ts` sends root-absolute asset requests back into the site's folder. |
| `public/og/` + `scripts/og.ts` | **Share images (1200x630), one per page**: `<page-key>.png` (Layout uses `/og/<page>.png` by default). Made by `npm run og` (satori + sharp, templates in `src/lib/og/cards.ts`, colors read from the `@theme` tokens, card copy per page in the `COPY` map in `scripts/og.ts`). Re-run and commit after adding a page, post or guide. **Showcase cards are never files**: `/showcase/og/<path>.jpg` and `/showcase/og/index.jpg` are drawn on request from R2 (`src/pages/showcase/og/`, cached in memory), so new previews get one automatically. |
| `src/pages/[slug].astro` | **Short links** `alisamadii.com/<slug>` (made in admin.alisamadii.com › Links): on demand, asks the api, 307 + noindex, unknown → 404 page. Real pages win; a new top-level page or `public/` folder must be added to `RESERVED_SHORT_SLUGS` in `packages/trpc/src/lib/short-links/shared.ts` (its test checks). |
| `astro.config.mjs` `redirects` | 301s from old URLs (e.g. `/services/seo-analytics` → `/services/seo-aeo`, `/ecommerce` → `/services/ecommerce-website-development`). |
| `src/styles/global.css` | Tailwind import, **`@theme` design tokens** (every color, fonts), base resets, page keyframes. |
| `src/layouts/Layout.astro` | `<html>`/`<head>` (SEO, Open Graph, JSON-LD, fonts, ClientRouter, the hub AI chat widget `chat-widget.js`), Header, Footer. The widget's `#agency-chat` is moved into each new page on `astro:before-swap`. |
| `src/components/` | Shared: `Header`, `Footer`, `CtaBand`, `Faq` (+ FAQPage schema), `PostHero`, `PostEnd`, `StepForm.tsx` (Preact 3-step form). Page-specific parts live in `src/components/<page>/`. |
| `src/pages/` | One file per page (see the route list in `.claude/skills/alisamadii-site/SKILL.md`). |
| `src/pages/sitemap.xml.ts`, `robots.txt.ts`, `llms.txt.ts` | Generated from `_site.json` (the sitemap also lists every docs guide and every showcase preview, on demand). |
| `src/assets/` | Photos, rendered with `<Image />` from `astro:assets`. Journal entries keep one folder per client: `src/assets/journal/<slug>/` (`cover.jpg`, `before.jpg`, `after.jpg`, …). |
| `public/` | Brand "A" mark icons (`favicon.ico`, `icon-192.png`, `icon-512.png` (also the schema logo), `apple-touch-icon.png`, `site.webmanifest`), `og.jpg` (last-resort share image), `og/` (per-page share cards, see above). |

## Conventions (keep these)
- **Facts live in `_site.json` only.** Components read `site.phone`, `site.tel`, `site.email`,
  `site.links.booking`… Never type the phone number or email into a page.
- **Styling = Tailwind utilities on the markup.** Colors only as `@theme` tokens (`bg-ink`, `text-coral`,
  `border-ink/12`, `var(--color-x)` inside arbitrary values). No hex/rgb literals, no `<style>` blocks,
  no `@apply`, no class names built from string pieces (write full class strings; data that varies per item
  carries full class strings like `bg: "bg-hazara"`).
- **Preflight is off on purpose.** The design relies on browser defaults (heading margins, inline SVGs,
  native buttons). Don't add `@import "tailwindcss"` (which brings Preflight back) without re-checking every page.
  `@layer base` only sets border-box sizing, font inheritance on form controls, and `[hidden] { display: none }`.
  Home was designed without border-box sizing, so it passes `boxSizing="content"` to the Layout.
- A one-sided dashed border needs the side style too (`border-t-2 [--tw-border-style:dashed]`), because
  without Preflight `border-dashed` turns on all four sides.
- **Behavior is colocated.** Each component/page owns a `<script>` for its own markup, wrapped in
  `document.addEventListener("astro:page-load", …)` because the site uses Astro's ClientRouter.
  Global listeners are removed on `astro:before-swap` (AbortController). Complex widgets are Preact islands:
  the Home hero (`src/components/home/Hero.tsx`), the contact wizard (`src/components/contact/ContactWizard.tsx`)
  and the 3-step request form (`src/components/StepForm.tsx`). Islands take colors as token names and apply
  them through CSS variables.
- **Links are clean and extensionless** (`/contact`, `/#work`):
  `trailingSlash: "never"` with `build.format: "directory"` (the node server resolves `about/index.html` this way).
- **Fonts** come from `@fontsource-variable/*` imports in the Layout (with preloads). Never add Google Fonts
  links and never use Astro's `<Font />` (it flashes on every page swap with the ClientRouter).
- Forms that will post to a real endpoint need `data-astro-reload` on the `<form>` (or submit via `fetch`).
- **Copy rules from the brief:** no prices, no Google Ads, promise only what we control (no "more calls",
  "rank #1", guarantees), real Google rating only (live from Javably, fallback `variables.rating`), showcase items
  labelled "Sample preview", apps/stores are add-ons, one H1 per page, no made-up stats.
- **Jacksonville only (2026-12-13).** The one search target is "Jacksonville web design" / "web design agency
  Jacksonville", and the **homepage is the Jacksonville page**: its title is "Ali Samadi Agency | Jacksonville Web Design
  & Development" (brand first, the word "Agency" once), the H1 carries the small line "Jacksonville web design agency" above the headline, and the local
  sections (the client map, the Jacksonville FAQs) live in `src/pages/index.astro`.
  There are **no city pages**: `/locations` and `/locations/*` 301 to `/`. Never add a page for another city
  and never write copy that targets one. Nearby places (Orange Park, St. Augustine, Fernandina Beach, Ponte
  Vedra) are plain text only. We still take clients elsewhere by video call; say so, don't target it.
- Schema/JSON-LD states facts only. One business entity (Jacksonville); Home adds a `Service` with
  Jacksonville as `areaServed`, never a second LocalBusiness. `seo.site.sameAs` includes the Google Business
  Profile link; every `variables.listings` entry (Google, Yelp, Nextdoor, Bing Maps; Apple Maps once approved) is added to
  `sameAs` automatically and shown as a chip in the footer's "Find us on" row, so a new listing = one entry there (+ its icon in `src/data/social-icons.ts`). The street address and hours stay empty in `_site.json` (home-based
  business); don't add `AggregateRating`/`Review` markup unless real reviews are on the page.

## Before launch (open items)
- Verify the map pins (Bunny’s, Jax Auto Lab in `projects.ts` `location.geo`) against Google Maps.
- Index pages (showcase, work cards) link every card to the single example
  page that exists; update the links as pages are added.
- Journal: #01 Jax Auto Lab (/journal/jax-auto-lab), #02 Bunny's, #03 EmpowerHer (/journal/empowerher, remote: looping muted cover video in public/journal/empowerher/story.mp4, poster = src/assets/journal/empowerher/cover.jpg). The index lists entries newest first.
- Legal pages contain "[Confirm wording: …]" placeholders.
- `seo.pages.*.description` texts were written from each page's intro copy; review them.

## Finish every change with
`npm run build` (0 errors), then look at the changed page with `npm run preview`.
