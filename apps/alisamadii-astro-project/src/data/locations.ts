// Every city page, in one place. One entry = one page at /locations/<slug>, plus its card on /locations,
// its footer link, its sitemap + llms.txt line and the "Other cities" links. Nothing else needs editing.
// Rules: we are based in Jacksonville only. Never claim an office, staff or clients in a city we don't have.
// Each city needs its own title, description, H1, intro, market copy and FAQs (no copy-paste with the name swapped).

export type IndustryKey = "pest-control" | "handyman" | "restaurants" | "barbershops";

export type Location = {
  slug: string;
  city: string;
  state: string;
  county: string;
  region: string;
  /** Our real base: in-person meetings and the client map. Only Jacksonville. */
  home?: boolean;
  /** One line for the /locations card */
  note: string;
  seo: { title: string; description: string };
  pill: string;
  /** H1 in three parts: before, highlighted, after */
  h1: [string, string, string];
  intro: string;
  /** Facts shown in the hero card when the city has no client map */
  facts: { label: string; text: string }[];
  market: { eyebrow: string; title: string; paragraphs: string[] };
  challenges: { title: string; text: string }[];
  /** What each industry page link says about this city */
  industries: Record<IndustryKey, string>;
  steps: { n: string; t: string; d: string }[];
  stepsTitle: [string, string];
  faqTitle: string;
  faqs: { q: string; a: string }[];
  /** Nearby places we also work with (plain labels, not pages) */
  nearby: string[];
  cta: string;
};

const remoteSteps = [
  { n: "01", t: "Video call", d: "20 minutes, free. You get a plan and a written quote." },
  { n: "02", t: "Build", d: "You review real, working pages on your own phone." },
  { n: "03", t: "Own it", d: "Your domain, code and content. Edit it yourself anytime." },
];

export const locations: Location[] = [
  {
    slug: "jacksonville",
    city: "Jacksonville",
    state: "FL",
    county: "Duval County",
    region: "North Florida",
    home: true,
    note: "Home base, where we meet clients in person.",
    seo: {
      title: "Jacksonville Web Design & Development | Ali Samadi Agency",
      description: "Custom websites from a Jacksonville web designer you can meet in person. Fast, easy to edit and 100% yours, like Jax Auto Lab and Bunny’s Donut Shop.",
    },
    pill: "Our home base",
    h1: ["Web design for ", "Jacksonville", " businesses."],
    intro: "We’re local. Meet in person, call a 904 number, and get a custom website that’s fast, easy to edit and 100% yours.",
    facts: [],
    market: {
      eyebrow: "Why local helps",
      title: "A big city, built out of neighborhoods.",
      paragraphs: [
        "Jacksonville covers more land than any other city in the lower 48 states. A customer in Mandarin and a customer at the Beaches are a long drive apart, and both search for a business close to them.",
        "So a Jacksonville website has to say clearly where you are and which parts of town you cover. We build that in from the start: your neighborhoods, your service area and your hours, written as real text that Google and AI assistants can read.",
      ],
    },
    challenges: [
      { title: "Say which side of town", text: "Southside, Riverside, Arlington, the Beaches. Your pages name the areas you really serve." },
      { title: "Made for phones first", text: "Local customers look you up on a phone. Call, directions and booking are always one tap away." },
      { title: "Meet the person building it", text: "We can sit down at your shop, take the photos and walk through the site together." },
    ],
    industries: {
      "pest-control": "Pest control websites in Jacksonville",
      handyman: "Handyman websites in Jacksonville",
      restaurants: "Restaurant websites in Jacksonville",
      barbershops: "Barbershop websites in Jacksonville",
    },
    steps: [
      { n: "01", t: "Meet", d: "Coffee, your shop, or a video call. 20 minutes, free." },
      { n: "02", t: "Build", d: "You review real pages. Simple sites go live in about a day." },
      { n: "03", t: "Own it", d: "Your domain, code and content. Edit it yourself anytime." },
    ],
    stepsTitle: ["Three steps, ", "in person or online."],
    faqTitle: "Questions from local owners.",
    faqs: [
      { q: "Who builds custom websites in Jacksonville, FL?", a: "Ali Samadi Agency is a web design and development agency based in Jacksonville, FL. Ali Samadi designs and hand-codes each website himself, and Jacksonville clients can meet him in person." },
      { q: "Can we meet in person?", a: "Yes. We’re based in Jacksonville and happy to meet at your business." },
      { q: "Do you build English and Spanish sites?", a: "Yes. Real translated pages, not a translate button." },
      { q: "How much does a website cost in Jacksonville?", a: "Every project is quoted for your business after a free 20-minute call. You get the price in writing before any work starts." },
      { q: "How fast can it go live?", a: "Simple sites go live the day after you approve them." },
    ],
    nearby: ["Orange Park", "St. Augustine", "Fernandina Beach", "Ponte Vedra"],
    cta: "Let’s build your Jacksonville website.",
  },
  {
    slug: "miami",
    city: "Miami",
    state: "FL",
    county: "Miami-Dade County",
    region: "South Florida",
    note: "English and Spanish websites, built over video calls.",
    seo: {
      title: "Miami Web Design & Development | Ali Samadi Agency",
      description: "Custom, hand-coded websites for Miami small businesses, in English and Spanish. Built remotely from Jacksonville, FL, with a written quote before work starts.",
    },
    pill: "Serving Miami by video call",
    h1: ["Web design for ", "Miami", " businesses."],
    intro: "Custom websites in English and Spanish, hand-coded and fast on every phone. We’re based in Jacksonville and work with Miami owners by video call.",
    facts: [
      { label: "Where we are", text: "Based in Jacksonville, FL. No Miami office." },
      { label: "How we meet", text: "Video call, phone or text. Same person every time." },
      { label: "Languages", text: "English and Spanish pages, written for each." },
    ],
    market: {
      eyebrow: "Building for Miami",
      title: "Two languages, one website.",
      paragraphs: [
        "Many Miami customers search, read and book in Spanish. A translate button gives them awkward text and gives Google nothing to index. We build a real Spanish version of each page, with its own address, title and description, next to the English one.",
        "Miami is also a crowded market for almost every trade. A template site looks like the ten others next to it. A custom design, built around your photos and your services, is how a small business looks established from the first screen.",
      ],
    },
    challenges: [
      { title: "Real Spanish pages", text: "Each page is written in both languages and linked correctly, so search engines show the right one." },
      { title: "Neighborhoods, by name", text: "Brickell, Little Havana, Doral, Hialeah. Your site lists the areas you actually cover." },
      { title: "Stand out from templates", text: "A design made for your business, not a theme shared with your competitors." },
    ],
    industries: {
      "pest-control": "Pest control websites for Miami companies",
      handyman: "Handyman websites for Miami contractors",
      restaurants: "Restaurant websites for Miami kitchens",
      barbershops: "Barbershop websites for Miami shops",
    },
    steps: remoteSteps,
    stepsTitle: ["Three steps, ", "all online."],
    faqTitle: "Questions from Miami owners.",
    faqs: [
      { q: "Do you have an office in Miami?", a: "No. Ali Samadi Agency is based in Jacksonville, FL. We work with Miami businesses by video call, phone and Client Hub, and you always talk to the developer building your site." },
      { q: "Can you build a website in English and Spanish?", a: "Yes. Ali Samadi Agency builds a real Spanish version of each page with its own URL, title and description, instead of a translate button. Visitors can switch language on any page." },
      { q: "How does a remote website project work?", a: "It starts with a free 20-minute video call. You get a written quote, then review real, working pages on your own phone as they are built. Edits after launch happen in Client Hub or by sending us a message." },
      { q: "How much does a website cost for a Miami business?", a: "Every project is quoted for the business, not the city. After the free call you get a written price before any work starts." },
    ],
    nearby: ["Miami Beach", "Coral Gables", "Hialeah", "Doral"],
    cta: "Let’s build your Miami website.",
  },
  {
    slug: "orlando",
    city: "Orlando",
    state: "FL",
    county: "Orange County",
    region: "Central Florida",
    note: "Websites that stay current through busy seasons.",
    seo: {
      title: "Orlando Web Design & Development | Ali Samadi Agency",
      description: "Hand-coded websites for Orlando restaurants, shops and home service companies. Easy to update yourself as hours and menus change. Built remotely from Jacksonville.",
    },
    pill: "Serving Orlando by video call",
    h1: ["Web design for ", "Orlando", " businesses."],
    intro: "Custom websites you can update yourself when hours, menus and specials change. We’re based in Jacksonville and work with Orlando owners by video call.",
    facts: [
      { label: "Where we are", text: "Based in Jacksonville, FL. No Orlando office." },
      { label: "How we meet", text: "Video call, phone or text. Same person every time." },
      { label: "After launch", text: "Change hours, menus and photos yourself in Client Hub." },
    ],
    market: {
      eyebrow: "Building for Orlando",
      title: "Visitors today, neighbors all year.",
      paragraphs: [
        "Orlando businesses serve two kinds of customers: people in town for a few days, and people who live in Winter Park, Lake Nona or Kissimmee year round. Visitors decide quickly on a phone. Locals come back if the details were right.",
        "Both need the same thing from a website: correct hours, a current menu or service list, and a clear way to call or book. With Client Hub you change those yourself in a minute, so the site is never a season behind.",
      ],
    },
    challenges: [
      { title: "Hours that are always right", text: "Holiday and seasonal hours are simple to change, and match what Google shows." },
      { title: "Quick answers on a phone", text: "Menu, prices you choose to show, parking and booking, without pinching and zooming." },
      { title: "Clear service areas", text: "Home service companies list each area they cover across Orange, Seminole and Osceola counties." },
    ],
    industries: {
      "pest-control": "Pest control websites for Orlando companies",
      handyman: "Handyman websites for Orlando contractors",
      restaurants: "Restaurant websites for Orlando kitchens",
      barbershops: "Barbershop websites for Orlando shops",
    },
    steps: remoteSteps,
    stepsTitle: ["Three steps, ", "all online."],
    faqTitle: "Questions from Orlando owners.",
    faqs: [
      { q: "Do you work with Orlando businesses?", a: "Yes. Ali Samadi Agency is based in Jacksonville, FL, and builds websites for Orlando businesses remotely, by video call and Client Hub. There is no Orlando office." },
      { q: "Can I change my hours and menu myself?", a: "Yes. Every Ali Samadi Agency website comes with Client Hub, where you change text, photos, hours and menu items, preview the result, then publish." },
      { q: "Will my website work with my booking or ordering system?", a: "Yes. We build the website around the tools you already use, such as Square, Shopify, Wix, Squire or Booksy, so orders and bookings stay where they are." },
      { q: "How long does an Orlando website project take?", a: "Simple sites go live the day after you approve the design. Most others take a few days, and fully custom builds take one to two weeks. You get the timeline in writing first." },
    ],
    nearby: ["Winter Park", "Kissimmee", "Lake Nona", "Sanford"],
    cta: "Let’s build your Orlando website.",
  },
  {
    slug: "tampa",
    city: "Tampa",
    state: "FL",
    county: "Hillsborough County",
    region: "Tampa Bay",
    note: "One website for a service area on both sides of the bay.",
    seo: {
      title: "Tampa Web Design & Development | Ali Samadi Agency",
      description: "Custom websites for Tampa Bay small businesses, with a clear page for each area you serve. Hand-coded, fast and yours to keep. Built remotely from Jacksonville.",
    },
    pill: "Serving Tampa Bay by video call",
    h1: ["Web design for ", "Tampa", " businesses."],
    intro: "Custom websites for companies that work across Tampa Bay, with every service and area explained clearly. We’re based in Jacksonville and work with Tampa owners by video call.",
    facts: [
      { label: "Where we are", text: "Based in Jacksonville, FL. No Tampa office." },
      { label: "How we meet", text: "Video call, phone or text. Same person every time." },
      { label: "Built for", text: "Service companies covering more than one city." },
    ],
    market: {
      eyebrow: "Building for Tampa Bay",
      title: "One region, several cities.",
      paragraphs: [
        "A Tampa service company rarely works in Tampa alone. The same truck goes to St. Petersburg, Clearwater and Brandon in one week, and a customer in each place wants to know that you come to them.",
        "We plan the site around that. Each area you really serve gets its own page with its own details, and each service gets a page that explains what is included. No copied pages with only the city name changed.",
      ],
    },
    challenges: [
      { title: "A page per real service area", text: "Written for that area, with the jobs you do there. Only places you actually travel to." },
      { title: "Storm-season updates", text: "Post a notice, change hours or add an emergency number yourself, in minutes." },
      { title: "Estimates with photos", text: "A request form that takes pictures, so you can quote before you drive across the bridge." },
    ],
    industries: {
      "pest-control": "Pest control websites for Tampa Bay companies",
      handyman: "Handyman websites for Tampa Bay contractors",
      restaurants: "Restaurant websites for Tampa kitchens",
      barbershops: "Barbershop websites for Tampa shops",
    },
    steps: remoteSteps,
    stepsTitle: ["Three steps, ", "all online."],
    faqTitle: "Questions from Tampa owners.",
    faqs: [
      { q: "Do you have an office in Tampa?", a: "No. Ali Samadi Agency is based in Jacksonville, FL. Tampa Bay businesses work with us by video call, phone and Client Hub, directly with the developer who builds the site." },
      { q: "Can my website cover Tampa, St. Petersburg and Clearwater?", a: "Yes. Ali Samadi Agency builds a separate page for each area you really serve, each with its own text, so customers and search engines can see where you work." },
      { q: "Do you guarantee my Tampa business will rank on Google?", a: "No. Nobody can honestly promise rankings. We build a fast, mobile-friendly site with clear page titles, service-area pages and structured data, which gives Google what it needs to understand your business." },
      { q: "Who owns the website when it is finished?", a: "You do. Your domain, code and content are in your name once the project is paid in full, with no lock-in." },
    ],
    nearby: ["St. Petersburg", "Clearwater", "Brandon", "Wesley Chapel"],
    cta: "Let’s build your Tampa website.",
  },
];

/** Look up one city by slug. Throws on a typo so the build fails loudly. */
export const location = (slug: string): Location => {
  const l = locations.find((x) => x.slug === slug);
  if (!l) throw new Error(`Unknown location "${slug}"`);
  return l;
};

export const locationPath = (l: Location) => `/locations/${l.slug}`;
