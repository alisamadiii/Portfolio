/**
 * Every blog post as a card, newest first. One list for /blog (first = featured), "Keep reading" (PostEnd)
 * and anything else that links to posts. `id` is the URL slug: /blog/<id>.
 * Markdown posts live in src/content/blog/<id>.md; the Hazara case study is its own page
 * (src/pages/blog/hazara-oregon-speed-case-study.astro). Cover colors are full utility classes.
 */
export type PostCard = { id: string; href: string; date: string; title: string; text: string; mark: string; bg: string; ink: string; ring: string; image?: string; imageAlt?: string };

const post = (p: Omit<PostCard, "href">): PostCard => ({ ...p, href: `/blog/${p.id}` });

export const posts: PostCard[] = [
  post({ id: "how-much-does-a-website-cost-jacksonville", date: "DEC 11, 2026", title: "How much does a website cost in Jacksonville? (2026)", text: "Most local businesses need a simple, well-designed site. Mine start at $699 plus $25 a month. What moves the price, what other shops charge, and when to pay less.", mark: "$699", bg: "bg-ink", ink: "text-coral", ring: "border-coral/25", image: "/blog/website-cost-jacksonville-hero.webp", imageAlt: "Ali Samadi pointing at his agency website on a monitor with a price tag" }),
  post({ id: "hazara-oregon-speed-case-study", date: "AUG 22, 2026", title: "How to fix a slow website (one image did most of it)", text: "A client case study: one oversized image, the fixes that followed, and a quick way to test your own site’s speed.", mark: "19.9s", bg: "bg-coral", ink: "text-ink", ring: "border-white/30", image: "/blog/hazara-hero.webp", imageAlt: "Before-and-after Lighthouse scores: performance 74 up to 93" }),
  post({ id: "why-is-my-website-slow", date: "AUG 22, 2026", title: "Why is my website slow? The real reasons and fixes", text: "How slow sites lose customers and rankings, and the usual causes: images, hosting and bloat.", mark: "Slow?", bg: "bg-ink", ink: "text-coral", ring: "border-coral/25" }),
  post({ id: "match-website-colors-to-logo", date: "AUG 8, 2026", title: "How to match website colors to your logo (no guessing)", text: "Pull your logo’s exact hex codes, use the 60-30-10 rule, and put the accent where it converts.", mark: "#", bg: "bg-glaze-yellow", ink: "text-glaze-ink", ring: "border-glaze-pink/50" }),
  post({ id: "who-should-own-your-domain-name", date: "AUG 8, 2026", title: "Who should own your domain name? You. Always you.", text: "Why your domain belongs in your own account, and your code and content stay yours.", mark: ".com", bg: "bg-hazara", ink: "text-hazara-ink", ring: "border-hazara-ink/15" }),
  post({ id: "web-design-process", date: "AUG 5, 2026", title: "The web design process: four steps from idea to live", text: "Discovery, strategy, execution and launch: how long it takes, and where AI fits in.", mark: "1→4", bg: "bg-tint", ink: "text-ink", ring: "border-coral/45" }),
];

export const postCard = (id: string) => posts.find((p) => p.id === id);
