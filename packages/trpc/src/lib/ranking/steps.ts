// Ranking (Local SEO) steps: the 6 sections and 29 steps from the design
// handoff (client-hub-design/ranking-handoff/data/steps.json). Step ids are
// the stored keys (hub_ranking_step.step_id): never rename or reuse one.
// source "google" steps are computed from the Google Business Profile sync
// (rules.ts) and never ticked by hand. Client-safe.

export type RankingStepSource = "manual" | "google";

export type RankingStep = {
  id: string;
  title: string;
  /** Why it matters, shown when the row is open. Empty = nothing to show. */
  why: string;
  source: RankingStepSource;
};

export type RankingSection = {
  id: string;
  title: string;
  /** Short name for the sections nav and the Next up eyebrow. */
  short: string;
  sub: string;
  /** Manual steps reset on the 1st of every month (Every month section). */
  repeatsMonthly: boolean;
  hasListings: boolean;
  hasReviewsStrip: boolean;
  steps: RankingStep[];
};

export const RANKING_SECTIONS: readonly RankingSection[] = [
  {
    id: "p1",
    title: "Google Business Profile",
    short: "Google profile",
    sub: "The listing that shows on Google Maps and the map box.",
    repeatsMonthly: false,
    hasListings: false,
    hasReviewsStrip: false,
    steps: [
      { id: "g1", title: "Profile verified", why: "Nothing else works until Google trusts the profile is yours.", source: "google" },
      { id: "g2", title: "Main category set", why: "The single biggest signal for which searches you show up in.", source: "google" },
      { id: "g3", title: "Name exactly as registered", why: "No city or keywords in the name. Google can suspend profiles for that.", source: "google" },
      { id: "g4", title: "Service area set, address hidden", why: "Home-based businesses hide the address and list the areas they serve.", source: "google" },
      { id: "g5", title: "Services listed with a short description each", why: "Helps Google match you to searches like \"restaurant website\".", source: "google" },
      { id: "g6", title: "Hours and attributes filled in", why: "Complete profiles get shown more often.", source: "google" },
      { id: "g7", title: "At least 10 real photos", why: "Work samples, you at work, the business card. No stock photos.", source: "google" },
      { id: "g8", title: "Website and booking links added", why: "Each link is a way for a searcher to become a lead.", source: "google" },
    ],
  },
  {
    id: "p2",
    title: "Listings",
    short: "Listings",
    sub: "Same name, phone and website on every site that lists you.",
    repeatsMonthly: false,
    hasListings: true,
    hasReviewsStrip: false,
    steps: [
      { id: "l1", title: "Copy the business details from one place", why: "Small differences (\"Ali Samadi LLC\" vs \"Ali Samadi Agency\") confuse Google.", source: "manual" },
      { id: "l2", title: "Find old or duplicate listings", why: "An old phone number out there splits your trust in two.", source: "manual" },
    ],
  },
  {
    id: "p3",
    title: "Reviews",
    short: "Reviews",
    sub: "More recent, real reviews move you up the map.",
    repeatsMonthly: false,
    hasListings: false,
    hasReviewsStrip: true,
    steps: [
      { id: "r1", title: "Review link and QR code ready", why: "One tap for clients to leave a review.", source: "manual" },
      { id: "r2", title: "Ask every client after launch", why: "Same message, same timing, every time.", source: "manual" },
      { id: "r3", title: "Reply to every review within 2 days", why: "Replies show you are active and add your keywords naturally.", source: "google" },
      { id: "r4", title: "Reach 25 Google reviews", why: "A common point where profiles start to stand out locally.", source: "google" },
    ],
  },
  {
    id: "p4",
    title: "Website",
    short: "Website",
    sub: "Your site tells Google where you work and what you do.",
    repeatsMonthly: false,
    hasListings: false,
    hasReviewsStrip: false,
    steps: [
      { id: "w1", title: "A page for each city you serve", why: "Real local details and examples, not the same page with the city swapped.", source: "manual" },
      { id: "w2", title: "Business schema on every page", why: "Code that tells Google your name, phone, area and hours.", source: "manual" },
      { id: "w3", title: "Name and phone in the footer", why: "Matches the profile and listings exactly.", source: "manual" },
      { id: "w4", title: "Local questions answered on each city page", why: "Answers the questions people actually ask in that area.", source: "manual" },
      { id: "w5", title: "Loads fast on phones", why: "Most local searches happen on a phone.", source: "manual" },
      { id: "w6", title: "Service pages link to city pages", why: "Helps Google connect what you do with where you do it.", source: "manual" },
    ],
  },
  {
    id: "p5",
    title: "Local links and AI",
    short: "Links and AI",
    sub: "Other local sites and AI tools mentioning you.",
    repeatsMonthly: false,
    hasListings: false,
    hasReviewsStrip: false,
    steps: [
      { id: "a1", title: "Chamber member page links to the site", why: "A trusted local link.", source: "manual" },
      { id: "a2", title: "Join one local group or sponsor an event", why: "A school, team or meetup page that links back.", source: "manual" },
      { id: "a3", title: "Get mentioned by a local news site or blog", why: "A story about a client launch works well.", source: "manual" },
      { id: "a4", title: "Check what ChatGPT says about you", why: "Ask \"best website designer in Jacksonville\" and note if you show up.", source: "manual" },
    ],
  },
  {
    id: "p6",
    title: "Every month",
    short: "Every month",
    sub: "The small things that keep you moving up.",
    repeatsMonthly: true,
    hasListings: false,
    hasReviewsStrip: false,
    steps: [
      { id: "m1", title: "Post on the Google profile every week", why: "Fresh posts show the business is active.", source: "google" },
      { id: "m2", title: "Add 5 new photos", why: "", source: "google" },
      { id: "m3", title: "Reply to all new reviews", why: "", source: "google" },
      { id: "m4", title: "Run the map rank check", why: "Same 25 points, same keywords, every month.", source: "manual" },
      { id: "m5", title: "Send the monthly report to the client", why: "", source: "manual" },
    ],
  },
];

export const RANKING_STEPS: readonly (RankingStep & { sectionId: string })[] = RANKING_SECTIONS.flatMap((s) =>
  s.steps.map((step) => ({ ...step, sectionId: s.id }))
);

export const rankingStepById = (id: string) => RANKING_STEPS.find((s) => s.id === id);

/** The section a step belongs to. */
export const rankingSectionOf = (stepId: string) => RANKING_SECTIONS.find((s) => s.steps.some((step) => step.id === stepId));

/** "YYYY-MM" (UTC) for the Every month section's rows. */
export const rankingMonth = (now = new Date()) => now.toISOString().slice(0, 7);

/** The period a step's row is stored under: "" for one-time steps, the month for monthly ones. */
export const rankingPeriod = (stepId: string, now = new Date()) =>
  rankingSectionOf(stepId)?.repeatsMonthly ? rankingMonth(now) : "";
