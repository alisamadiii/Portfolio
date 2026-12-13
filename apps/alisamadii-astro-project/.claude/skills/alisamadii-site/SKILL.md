---
name: alisamadii-site
description: Edit the alisamadii.com Astro site (Ali Samadi Agency): business info, SEO, colors, page copy, forms, new pages, blog/journal/docs entries, photos. Read before changing anything.
---

# Editing alisamadii.com

Read `AGENTS.md` first for the stack and the rules. This file is the map: **which file owns which edit**.

## Where to edit what
| To change | Edit |
|---|---|
| Business name, phone, email, socials, booking link, Client Hub link, Google rating | `_site.json` → `variables` |
| Header links / header button | `_site.json` → `variables.nav`, `variables.cta` |
| Footer columns, legal links, "Currently taking new clients" | `_site.json` → `variables.footer` |
| A page's `<title>`, meta description, share image, URL, sitemap inclusion | `_site.json` → `seo.pages.<key>` |
| Site URL, theme color, default share image, social profiles for schema | `_site.json` → `seo.site` |
| Colors, fonts | `@theme` in `src/styles/global.css` (then use `bg-<name>`, `text-<name>`, `border-<name>/<alpha>`) |
| Head tags, JSON-LD for every page, header/footer placement | `src/layouts/Layout.astro`, builders in `src/data/seo.ts` |
| Bottom call-to-action box | `src/components/CtaBand.astro` (props: `title`, `text`, `bg`) |
| FAQ sections | the `faqs` array in each page's frontmatter → `<Faq items={…} />` (FAQPage schema updates itself) |
| 3-step request form (industry pages, Showcase) | `src/components/StepForm.tsx`; each page passes its own `formCfg` |
| Contact page wizard | `src/components/contact/ContactWizard.tsx` |
| Privacy / Terms text | `src/components/legal/LegalDoc.astro` (both documents; `/privacy` and `/terms` are thin wrappers) |
| "Follow the journey" signup logic | `src/scripts/journey-signup.ts` |
| "Keep reading" cards under blog posts | `src/data/posts.ts` |
| Service pages copy (all 7 under `/services/*`) | `src/data/services.ts` (one entry per service) |
| Service page layout (switcher, sections) | `src/components/service/ServiceBody.astro` |
| A service page's hero picture | `src/components/service/visuals/<Name>Visual.astro` |
| Partner program rate/text, partners site link | `_site.json` → `variables.partnerProgram`, `variables.links.partners` |
| Home promo bar (above the header) | `src/components/home/PromoBar.astro` |
| Google "write a review" link | `_site.json` → `variables.links.writeReview` |
| Old URL redirects | `astro.config.mjs` → `redirects` |
| A city page (copy, FAQs, title, description), or adding a city | `src/data/locations.ts` (one entry per city) |
| City page layout | `src/pages/locations/[city].astro` |

## Pages (route → file, `_site.json` key)
| Route | File | Key |
|---|---|---|
| `/` | `src/pages/index.astro` (hero island: `src/components/home/`) | `home` |
| `/services` | `services.astro` | `services` |
| `/services/<slug>` | `services/<slug>.astro`, 7 thin pages: web-development, ui-ux-design, brand-identity, seo-aeo, website-management, custom-web-apps, ios-apps | `service-<slug>` |
| `/pricing` | `pricing.astro` (quote builder, **no prices**) | `pricing` |
| `/work` | `work.astro` | `work` |
| `/about` | `about.astro` | `about` |
| `/contact` | `contact.astro` | `contact` |
| `/pest-control`, `/handyman`, `/restaurants`, `/barbershops` | one file each | same as route |
| `/showcase` | `showcase.astro` | `showcase` |
| `/free-preview` | `free-preview.astro` (ad landing page: pitch + `StepForm`, phone required, Jacksonville copy) | `free-preview` |
| `/app` | `app.astro` (Client Hub for iPhone: invite only, no public TestFlight link: "Ask for an invite" buttons are a mailto to `site.email`, install steps, FAQ; no form) | `app` |
| `/showcase/jose-artigas-…` | `showcase/jose-artigas-handyman-services--ChIJaVer_JnN5YgR0XOdaqClZD8.astro` (preview template, kept out of the sitemap) | `showcase-item` |
| `/ecommerce`, `/newsletter` | one file each | same as route |
| `/locations` | `locations.astro` | `locations` |
| `/locations/<city>` | `locations/[city].astro`, one page per entry in `src/data/locations.ts` (jacksonville, miami, orlando, tampa) | none: title/description come from the entry's `seo` |
| `/blog` | `blog.astro` | `blog` |
| `/blog/why-is-my-website-slow` | `blog/why-is-my-website-slow.astro` (post template) | `post-why-slow` |
| `/docs` | `docs.astro` (search overlay script) | `docs` |
| `/docs/client-hub/getting-started` | `docs/client-hub/getting-started.astro` (doc template) | `doc-getting-started` |
| `/journal` | `journal.astro` | `journal` |
| `/journal/bunnys-donut-shop` | `journal/bunnys-donut-shop.astro` (journal entry template) | `journal-bunnys` |
| `/partners` | `partners.astro` (links out to partners.alisamadii.com) | `partners` |
| `/review` | `review.astro` (noindex, not in sitemap; for past clients) | `review` |
| `/privacy`, `/terms` | `privacy.astro`, `terms.astro` | `privacy`, `terms` |
| 404 | `404.astro` | `not-found` |

## Recipes
**New page:** create `src/pages/<name>.astro` with `<Layout page="<key>" nav="…">`, add `seo.pages.<key>`
(`title`, `description`, `path`) to `_site.json`. The sitemap and llms.txt pick it up from there.

**New city:** add one entry to `src/data/locations.ts` (copy the shape of an existing one, write every text
field fresh for that market, keep "based in Jacksonville, no office here" facts true). The page, `/locations`
card, footer link, sitemap, llms.txt and cross-links follow. Do not touch the homepage or `_site.json`.

**New blog post / journal entry / doc / service page:** copy the matching template file listed above,
change its content, add its `seo.pages` entry, and link it from the index page (blog/journal/docs/locations
cards currently all point at the single existing example; locations are data-driven, see above). For blog posts also add a card to
`src/data/posts.ts`.

**New service page:** add an entry to `src/data/services.ts` (it appears in every service page's switcher
automatically), add a hero picture in `src/components/service/visuals/`, copy one of
`src/pages/services/*.astro`, and add `seo.pages.service-<slug>` to `_site.json`.

**New photo:** put it in `src/assets/…` and render it with `<Image src={…} alt="…" widths={[…]} sizes="…" />`.

**New color:** add `--color-<name>: #HEX;` to `@theme` in `global.css`, then use the utility. Never put the hex
in a page.

## `_site.json` notes
- `variables.tel` is the `tel:` form of `phone`; change both together.
- `variables.address.street` and `hours` are intentionally empty (home-based business): schema leaves them out.
- `seo.pages.<key>` must match the `page="…"` prop of the page file; `path` is used by the sitemap/llms.txt;
  `sitemap: false` keeps a page out of the sitemap.
- `variables.rating` is the real Google rating (5.0 · 3 reviews); update it, don't round it up.

## Rules
- Tailwind utilities only; colors through tokens. No hex, no `<style>`, no `@apply`, full class strings only.
- Behavior goes in a `<script>` next to its markup, inside `astro:page-load`.
- Hide toggled elements with the `hidden` attribute (a base rule makes it win over display utilities).
- Copy: no prices, no Google Ads, no promised results (calls, leads, rankings). Brand-level copy everywhere; city targeting only in `locations.ts`; we are based in Jacksonville and have no other office.
- Finish with `npm run build` (0 errors) and check the page in `npm run preview`.
