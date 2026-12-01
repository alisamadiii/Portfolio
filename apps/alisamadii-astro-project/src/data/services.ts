/** The seven service pages: one entry per page, rendered by src/components/service/ServiceBody.astro.
 *  Edit a service page's copy here. The hero picture lives in src/components/service/visuals/. */
export type ServiceKey = "web-development" | "ui-ux-design" | "brand-identity" | "seo-aeo" | "website-management" | "custom-software" | "ios-apps";

export type Service = {
  key: ServiceKey;
  label: string;
  path: string;
  /** _site.json seo.pages key */
  page: string;
  h1: { lead: string; accent: string; tail?: string };
  intro: string;
  chips: string[];
  whyTitle: string;
  why: { title: string; text: string; icon: string }[];
  stepsTitle: string;
  steps: { title: string; text: string }[];
  techLabel: string;
  tech: string[];
  faqs: { q: string; a: string }[];
  pairs: string[];
  cta: string;
};

export const services: Service[] = [
  {
    key: "web-development", label: "Web development", path: "/services/web-development", page: "service-web-development",
    h1: { lead: "Custom websites, built fast and ", accent: "built to last." },
    intro: "Hand-coded sites for small businesses: quick to load, easy for Google and AI to understand, and 100% yours.",
    chips: ["Simple sites live in about a day", "Edit it yourself", "Your code, your domain"],
    whyTitle: "Your website is the first thing customers check.",
    why: [{ title: "Fast on every phone", text: "Pre-built pages on a global network. Speed is a launch requirement.", icon: "M13 3L5 14h6l-1 7 8-11h-6l1-7z" }, { title: "Found by Google & AI", text: "Clean code, a sitemap and business details search engines and AI assistants can read.", icon: "M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" }, { title: "Edit it yourself", text: "Change text and photos in Client Hub. It publishes on save.", icon: "M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" }, { title: "100% yours", text: "Code in your own repository. Your domain, your content.", icon: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z" }],
    stepsTitle: "Four steps, no hand-offs.",
    steps: [{ title: "Scope", text: "Pages, features and a written quote, before any work starts." }, { title: "Design & build", text: "Design and code happen together. You review real pages." }, { title: "Launch", text: "Live with forms and analytics connected. Simple sites in about a day." }, { title: "Maintain", text: "Optional hosting, care plan and Client Hub editing." }],
    techLabel: "BUILT WITH", tech: ["Astro", "Next.js", "React", "Postgres", "Global CDN"],
    faqs: [{ q: "How much does a website cost?", a: "Every project is quoted for your business. After a free 20-minute call you get a written price." }, { q: "Why not WordPress or Wix?", a: "Hand-coded sites are faster and more secure, with no plugins or database slowing them down." }, { q: "Can I edit the site myself?", a: "Yes. Changes you make in Client Hub publish automatically." }, { q: "How fast can you launch?", a: "Simple sites go live about a day after you confirm. Bigger builds get a timeline up front." }, { q: "What if I need more than a website?", a: "We build custom software and native iOS apps too." }],
    pairs: ["SEO & AEO", "Website management", "Online stores", "iOS apps"],
    cta: "Make the next step obvious.",
  },
  {
    key: "ui-ux-design", label: "UI/UX design", path: "/services/ui-ux-design", page: "service-ui-ux-design",
    h1: { lead: "Screens that feel ", accent: "obvious to use." },
    intro: "We design your website or app around what customers came to do: call, book or order. You review it on your phone before anything is built.",
    chips: ["Mobile-first", "Clickable prototype", "Designed and built by one person"],
    whyTitle: "Good design is the part people don’t notice.",
    why: [{ title: "One clear next step", text: "Every page leads to one main action: call, book or order.", icon: "M5 12h14M13 6l6 6-6 6" }, { title: "Made for thumbs", text: "Designed on a phone first, then scaled up to desktop.", icon: "M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2" }, { title: "Easy to read", text: "Big type, real contrast and short copy.", icon: "M4 7V5h16v2M9 19h6M12 5v14" }, { title: "Built as designed", text: "The person who designs it also codes it, so nothing gets lost.", icon: "M8 9l-4 3 4 3M16 9l4 3-4 3M14 5l-4 14" }],
    stepsTitle: "Four steps, one designer.",
    steps: [{ title: "Map", text: "What customers need to do, and what gets in their way today." }, { title: "Wireframe", text: "Simple layouts to agree on structure before any color." }, { title: "Design", text: "Your colors, type and real content, as a clickable prototype." }, { title: "Build", text: "Handed straight into code, or to your own team." }],
    techLabel: "YOU GET", tech: ["Wireframes", "Clickable prototype", "Design system", "Accessibility check"],
    faqs: [{ q: "How much does design cost?", a: "Every project is quoted for your business. After a free 20-minute call you get a written price." }, { q: "Do I see it before it’s built?", a: "Yes. You review the designs and click through a prototype on your own phone first." }, { q: "Can you redesign my current site?", a: "Yes. We keep what works and fix what slows people down." }, { q: "Who owns the designs?", a: "You do: the files, the design system and the finished site." }],
    pairs: ["Web development", "Brand identity", "Custom software", "iOS apps"],
    cta: "Let’s design something people get.",
  },
  {
    key: "brand-identity", label: "Brand identity", path: "/services/brand-identity", page: "service-brand-identity",
    h1: { lead: "A look that’s ", accent: "unmistakably yours." },
    intro: "Logo, colors and type that fit your trade, so your sign, your truck and your website all look like the same business.",
    chips: ["Logo & colors", "Fits your industry", "Files you own"],
    whyTitle: "People remember what looks consistent.",
    why: [{ title: "Looks the part", text: "A handyman should look like a handyman, a bakery like a bakery.", icon: "M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" }, { title: "Same everywhere", text: "Website, cards, truck and menus all match.", icon: "M4 6h16M4 12h16M4 18h16" }, { title: "Easy to use", text: "A one-page guide shows which logo and colors go where.", icon: "M6 3h9l4 4v14H6zM14 3v5h5" }, { title: "100% yours", text: "Every file, in every format you need.", icon: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z" }],
    stepsTitle: "Four steps to a brand.",
    steps: [{ title: "Listen", text: "Your trade, your customers and the shops you admire." }, { title: "Explore", text: "A few clear directions to react to, not a hundred." }, { title: "Refine", text: "We sharpen the one you pick until it feels right." }, { title: "Deliver", text: "Logo files, colors, fonts and a one-page guide." }],
    techLabel: "YOU GET", tech: ["Logo files", "Color palette", "Fonts", "One-page guide", "Social images"],
    faqs: [{ q: "How much does a brand cost?", a: "Every project is quoted for your business. After a free 20-minute call you get a written price." }, { q: "I already have a logo. Can you work with it?", a: "Yes. We can refresh it, or build colors and type around it." }, { q: "Do I own the logo?", a: "Yes. You get every file and full ownership." }, { q: "Can you design print pieces too?", a: "Yes: business cards, menus and signs that match your website." }],
    pairs: ["UI/UX design", "Web development", "Online stores", "Newsletter"],
    cta: "Let’s make it look like you.",
  },
  {
    key: "seo-aeo", label: "SEO & AEO", path: "/services/seo-aeo", page: "service-seo-aeo",
    h1: { lead: "Easy for Google ", accent: "and AI to understand." },
    intro: "We set up the technical side so search engines and AI assistants can read your business clearly: who you are, what you do, and where.",
    chips: ["Google Business Profile setup", "Schema & sitemap", "AI-readable pages"],
    whyTitle: "If Google can’t read it, it can’t show it.",
    why: [{ title: "Clear business details", text: "Name, phone, hours and service area, the same everywhere.", icon: "M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" }, { title: "Structured data", text: "Schema that tells search engines exactly what your pages are about.", icon: "M8 9l-4 3 4 3M16 9l4 3-4 3M14 5l-4 14" }, { title: "Fast pages", text: "Speed is part of how Google judges a page.", icon: "M13 3L5 14h6l-1 7 8-11h-6l1-7z" }, { title: "Answers AI can quote", text: "Plain FAQs and an llms.txt file AI assistants can read.", icon: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" }],
    stepsTitle: "Set up once. Checked after.",
    steps: [{ title: "Audit", text: "We look at what Google and AI see today." }, { title: "Fix", text: "Technical issues, missing details and slow pages." }, { title: "Mark up", text: "Schema, sitemap, llms.txt and your Google Business Profile." }, { title: "Check", text: "We watch Search Console for errors after launch." }],
    techLabel: "WE SET UP", tech: ["Search Console", "Sitemap", "Schema", "llms.txt", "Google Business Profile"],
    faqs: [{ q: "Can you get me to #1 on Google?", a: "No one can honestly promise that. We fix everything in our control so nothing technical holds you back." }, { q: "What is AEO?", a: "Answer engine optimization: making your site easy for AI assistants like ChatGPT or Google’s AI answers to read and quote." }, { q: "Is this included with a website?", a: "The basics are: every site we build ships with a sitemap, schema and fast pages." }, { q: "How much does it cost?", a: "Every project is quoted for your business. After a free 20-minute call you get a written price." }],
    pairs: ["Web development", "Website management", "Newsletter", "Brand identity"],
    cta: "Let’s get the basics right.",
  },
  {
    key: "website-management", label: "Website management", path: "/services/website-management", page: "service-website-management",
    h1: { lead: "We keep your site running. ", accent: "You run your business." },
    intro: "Hosting, updates and 24/7 uptime monitoring, and a real person to call when something looks off.",
    chips: ["Hosting & SSL", "24/7 uptime monitoring", "Edit it yourself in Client Hub"],
    whyTitle: "Websites break quietly.",
    why: [{ title: "Watched 24/7", text: "An automatic check runs every hour, day and night, and we get an alert if your site goes down.", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2" }, { title: "Secure", text: "SSL and updates handled, so the padlock stays on.", icon: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z" }, { title: "Changes on request", text: "Send us changes and we make them for you.", icon: "M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" }, { title: "A real person", text: "Call or text, and talk to the developer who built it.", icon: "M5 4h3l2 5-2.5 1.5a11 11 0 0 0 5 5L14 13l5 2v3a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z" }],
    stepsTitle: "How a care plan works.",
    steps: [{ title: "Move in", text: "Hosting, domain and SSL set up for you." }, { title: "Watch", text: "Hourly automatic checks, 24/7." }, { title: "Fix", text: "If something breaks, we fix it and tell you." }, { title: "Grow", text: "New pages or features when you need them, quoted first." }],
    techLabel: "WE HANDLE", tech: ["Hosting", "SSL", "Uptime checks", "Updates", "Client Hub"],
    faqs: [{ q: "How much is a care plan?", a: "It’s quoted for your site after a free 20-minute call. You get the price in writing." }, { q: "Can I still edit the site myself?", a: "Yes. Edit it any time in Client Hub; the care plan is there for everything else." }, { q: "What happens if my site goes down?", a: "The hourly check flags it, we fix it, and we let you know." }, { q: "What if I want to leave?", a: "Your code and domain are yours. We hand everything over." }],
    pairs: ["Web development", "SEO & AEO", "Newsletter", "Custom software"],
    cta: "Let’s take it off your plate.",
  },
  {
    key: "custom-software", label: "Custom software", path: "/services/custom-software", page: "service-custom-software",
    h1: { lead: "Software built around ", accent: "how your business works." },
    intro: "Custom systems that fix a specific problem in your business: messy spreadsheets, double data entry, tools that don’t talk to each other. Portals, dashboards and automations, built to fit.",
    chips: ["Built for your problem", "Portals & automations", "Yours to keep"],
    whyTitle: "When spreadsheets stop keeping up.",
    why: [{ title: "One place", text: "Requests, jobs and customers together, not in five apps.", icon: "M3 4h18v16H3zM3 9h18M9 9v11" }, { title: "Built around you", text: "Your steps and your words, not a template’s.", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.1a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" }, { title: "Less busywork", text: "Orders synced, reports sent and leads moved between tools automatically.", icon: "M13 3L5 14h6l-1 7 8-11h-6l1-7z" }, { title: "We use it too", text: "Our own Client Hub is custom software we built and run.", icon: "M5 12.5l4.5 4.5L19 7.5" }],
    stepsTitle: "Built in small steps.",
    steps: [{ title: "Find the problem", text: "Where your team loses time, and what fixing it is worth. Quoted in writing." }, { title: "Prototype", text: "Click through the main screens before we build." }, { title: "Build", text: "In small steps, so you can use it early." }, { title: "Launch & support", text: "Hosting, fixes and new features when you need them." }],
    techLabel: "BUILT WITH", tech: ["Next.js", "React", "Postgres", "Stripe", "Secure logins"],
    faqs: [{ q: "What problems can you solve?", a: "Anything your team does by hand that software could do: tracking jobs, quoting, scheduling, client portals, reports, syncing data between tools. Tell us what slows you down." }, { q: "How much does custom software cost?", a: "Every project is quoted for your business. After a free 20-minute call you get a written price." }, { q: "Do I own the code?", a: "Yes. It lives in your own repository." }, { q: "Can it connect to tools I already use?", a: "Often, yes. We check what’s possible while scoping." }],
    pairs: ["UI/UX design", "iOS apps", "Website management", "Web development"],
    cta: "Tell us what slows you down.",
  },
  {
    key: "ios-apps", label: "iOS apps", path: "/services/ios-apps", page: "service-ios-apps",
    h1: { lead: "Your business, ", accent: "on their home screen." },
    intro: "Native iPhone apps for rewards, ordering and booking. An add-on for businesses whose customers come back often.",
    chips: ["Native iOS", "Add-on to your website", "Your App Store listing"],
    whyTitle: "For customers who come back.",
    why: [{ title: "One tap to reorder", text: "Their usual order, ready in a tap.", icon: "M4 4h2l2.4 11h9.2L20 8H7M10 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM17 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z" }, { title: "Rewards they can see", text: "A stamp card that never gets lost in a wallet.", icon: "M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" }, { title: "Notifications", text: "Order ready, booking reminders, news: only what they opt into.", icon: "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" }, { title: "Matches your brand", text: "Same colors and feel as your website.", icon: "M3 4h18v16H3zM3 9h18" }],
    stepsTitle: "From idea to App Store.",
    steps: [{ title: "Plan", text: "Is an app worth it for you? We’ll tell you honestly." }, { title: "Design", text: "Screens designed for iPhone, reviewed on your phone." }, { title: "Build", text: "Native code, built in Xcode." }, { title: "Publish", text: "We handle App Store review and updates." }],
    techLabel: "BUILT WITH", tech: ["Swift", "SwiftUI", "Xcode", "App Store Connect"],
    faqs: [{ q: "Do I need an app?", a: "Most businesses don’t. It’s worth it when customers order or book often, and we’ll say so on the call." }, { q: "Do you build for Android?", a: "Right now we build native apps for iPhone." }, { q: "How much does an app cost?", a: "Every project is quoted for your business. After a free 20-minute call you get a written price." }, { q: "Is it a separate project?", a: "It’s an add-on. Most clients start with their website, then add an app." }],
    pairs: ["Web development", "Custom software", "UI/UX design", "Newsletter"],
    cta: "Let’s see if an app makes sense.",
  },
];

/** Cards for "Pairs well with" (services plus the store and newsletter pages). */
export const pairCards: Record<string, { title: string; text: string; href: string }> = {
  "Web development": { title: "Web development", text: "Custom, hand-coded websites that load fast.", href: "/services/web-development" },
  "UI/UX design": { title: "UI/UX design", text: "Screens that make the next step obvious.", href: "/services/ui-ux-design" },
  "Brand identity": { title: "Brand identity", text: "Logo, colors and type that fit your trade.", href: "/services/brand-identity" },
  "SEO & AEO": { title: "SEO & AEO", text: "Help Google and AI assistants understand you.", href: "/services/seo-aeo" },
  "Website management": { title: "Website management", text: "Hosting, updates and 24/7 monitoring.", href: "/services/website-management" },
  "Custom software": { title: "Custom software", text: "Systems, portals and automations built for your business.", href: "/services/custom-software" },
  "iOS apps": { title: "iOS apps", text: "Your business on your customers’ home screens.", href: "/services/ios-apps" },
  "Online stores": { title: "Online stores", text: "A custom storefront on Shopify, Wix or Square.", href: "/ecommerce" },
  "Newsletter": { title: "Newsletter", text: "Email your customers from your own domain.", href: "/newsletter" },
};

export const serviceByKey = (key: ServiceKey) => services.find((s) => s.key === key)!;
