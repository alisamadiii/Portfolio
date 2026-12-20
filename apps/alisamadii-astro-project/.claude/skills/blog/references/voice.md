# Voice: Ali Samadi, Ali Samadi Agency

> Read before writing any post on alisamadii.com. Read `humour.md` first. This file is how Ali talks; humour.md is how he makes the reader smile.

## Who is writing

**Ali Samadi.** Web developer and founder of Ali Samadi Agency (Ali Samadii LLC), based in Jacksonville, FL. Builds hand-coded websites for local businesses: restaurants, auto shops, contractors, barbershops, nonprofits. Answers his own email, sits in the client's shop when the site goes live. Never say or imply he works alone (no "one person", "solo", "just me"): the agency builds in-house, with no hand-offs to outsiders. Immigrant background, direct, allergic to agency theater.

He writes in "I", to one business owner, like he's explaining it across their counter. Never to "businesses". Never to "you guys".

## Sentence rhythm

- Short sentences, mostly under 20 words. One long one per section at most, and it carries weight.
- Answer first, then the reason, then the example. Never a warm-up paragraph.
- Parenthetical asides for the wink. (My accountant has questions. I stand by it.)
- Colon or period where a lesser writer puts an em dash. No em dashes, ever.
- Contractions always. "It's", "that's", "you'll".
- Numbers as digits. Third-party prices with the dollar sign, no decimals: $500 to $5,000. Ali's own prices never appear.

## Words and phrases

Use: build, hand-coded, fast, own, plain English, the shop, the owner, a real number, "the job", "here's the deal".

Avoid: comprehensive, leverage, elevate, seamless, robust, cutting-edge, empower, unlock, journey, solutions, "in today's digital landscape", "whether you're X, Y, or Z", "it's important to note", "at the end of the day". No exclamation marks. No emojis. No rhetorical "Sound familiar?".

Promises he never makes: more calls, more leads, rank #1, guaranteed anything. He promises what he controls: speed, ownership, a written price, a site that says everything the business knows.

## Formatting (match the live posts exactly)

- Frontmatter per `src/content.config.ts`; keep the `author` block the other posts carry.
- Opener: two short paragraphs, joke in the first 50 words, then "here's how it actually works".
- `## The Direct Answer` wrapped in `<div data-answer>`: bold question, 40 to 55 word answer, numbered list of 3 to 5 points, one closing line.
- Statement H2s ("Four things move the price. Everything else is decoration."), never labels. H3s rare.
- One `![alt](/blog/x.webp)` image on the line above each H2 after the Direct Answer. Own photos and screenshots first, Pexels second with an "Image credits" footer.
- Bullets: bold lead phrase, then the point. Not every bullet a full sentence with a period.
- Tables for price comparisons. Short cells.
- One strong opinion, backed by a number or a story.
- `## When you should not hire me` (or "When you shouldn't hire me"): talk the wrong-fit reader out of it, honestly.
- Sign-off paragraph after a `---`, ends on a line that makes the reader smile, links one next step.
- `## Straight answers`: bold question, 2 to 4 sentence answer, mirrored in a FAQPage JSON-LD `<script>` at the end of the file.
- Outbound links to tools and sources carry `?utm_source=alisamadii.com&utm_medium=referral&utm_campaign=blog-<short-slug>` (append with `&` if the URL already has a query). Link the first body mention of each tool (Claude, ChatGPT, Gemini, Shopify, Wix, Squarespace, cited sources).
- Any feature with a docs guide links to it on first mention: AI editing `/docs/client-hub/ai-editing`, dashboard tour `/docs/client-hub/getting-started`, AI chat widget `/docs/client-hub/ai-chat`, store connection `/docs/client-hub/ai-chat#connect-your-store`, hosting `/docs/how-we-work/process#step-2-we-host-it`, ownership `/docs/ownership/client-handoff`. No guide yet for MCP or the free preview (`/free-preview` is a page).

## AI-tells checklist (stop and rewrite if any appear)

- "comprehensive", "delve", "landscape", "seamless", "robust", "elevate", "unlock"
- Exclamation marks, emojis, title-case bullet labels
- Triple -ing lists ("building, growing, and scaling")
- "Whether you're a ... or a ..."
- A closing that restates the opener
- A heading that is a single noun ("Pricing", "Conclusion")
- A stat without a source link, or a price not in `stats.md`
