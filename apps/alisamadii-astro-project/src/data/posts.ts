/** Blog posts listed in "Keep reading" (PostEnd). Cover colors are full utility classes. */
export type PostCard = { id: string; href: string; date: string; title: string; mark: string; bg: string; ink: string; ring: string };

export const posts: PostCard[] = [
  { id: "speed", href: "/blog/why-is-my-website-slow", date: "AUG 22, 2026", title: "How to fix a slow website (one image did most of it)", mark: "19.9s", bg: "bg-coral", ink: "text-ink", ring: "border-white/30" },
  { id: "slow", href: "/blog", date: "AUG 22, 2026", title: "Why is my website slow? The real reasons and fixes", mark: "Slow?", bg: "bg-ink", ink: "text-coral", ring: "border-coral/25" },
  { id: "ses", href: "/blog", date: "AUG 9, 2026", title: "Amazon SES vs Resend: real pricing from an agency", mark: "SES", bg: "bg-empower", ink: "text-empower-ink", ring: "border-empower-ink/15" },
  { id: "colors", href: "/blog", date: "AUG 8, 2026", title: "How to match website colors to your logo (no guessing)", mark: "#", bg: "bg-glaze-yellow", ink: "text-glaze-ink", ring: "border-glaze-pink/50" },
  { id: "domain", href: "/blog", date: "AUG 8, 2026", title: "Who should own your domain name? You. Always you.", mark: ".com", bg: "bg-hazara", ink: "text-hazara-ink", ring: "border-hazara-ink/15" },
  { id: "process", href: "/blog", date: "AUG 5, 2026", title: "The web design process: four steps from idea to live", mark: "1→4", bg: "bg-tint", ink: "text-ink", ring: "border-coral/45" },
];
