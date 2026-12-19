// Home alerts (spec: client-hub-design/home-handoff/SPEC-alerts.md).
// Pure (no server imports) so the hub builds them from the queries Home
// already runs. Nothing is stored: every alert is derived from its source,
// so it disappears on its own once the cause is fixed. hub_alert_state only
// keeps a person's snoozes and dismissals, keyed by the alert id.
//
// Level decides the place: critical = banner, warning = To do row,
// good = badge on its number card, announcement = one card under To do.
// Info lives in the notification bell (hub_notification), not here.

export type AlertLevel = "critical" | "warning" | "good" | "announcement";
export type AlertCard = "leads" | "visitors" | "time" | "website";

export type Alert = {
  /** "<kind>:<subject>", stable across reads so a snooze sticks. */
  id: string;
  level: AlertLevel;
  kind: string;
  title: string;
  body?: string;
  tag?: "Broken" | "Urgent";
  /** Exactly one action. null on good-news badges. */
  action: { label: string; href: string; external?: boolean } | null;
  /** The number card a good-news badge sits on. */
  card?: AlertCard;
};

export type AlertState = { snoozedUntil?: string | Date | null; dismissedAt?: string | Date | null };

export type HomeSignals = {
  site?: {
    /** The website is down right now. */
    down: boolean;
    downSince?: string | null;
    /** Domain expiry date from Site Monitor. */
    domainExpiry?: string | null;
    host?: string | null;
  };
  /** Stripe subscription in past_due / unpaid / incomplete. */
  paymentFailed?: boolean;
  /** A plan offer the owner has not paid yet. */
  offer?: { planLabel: string; url: string } | null;
  /** Contacts waiting for a reply (inbox needs-reply), with when they started waiting. */
  waitingLeads?: { key: string; name: string | null; since: string }[];
  /** Updates (Settings › Updates) not done yet. */
  openUpdates?: { id: string; title: string; answered: number; total: number; answeredAt: string | Date | null }[];
  /** Setup steps, in order. Undone ones become To do rows. */
  setup?: { id: string; title: string; body: string; href: string; done: boolean; external?: boolean; cta?: string }[];
  /** When the project's first Google lead arrived. */
  firstGoogleLeadAt?: string | null;
  /** The last 7 days beat every earlier week (bestWeek()). */
  bestWeek?: boolean;
  /** A new app this project does not use yet. */
  newApp?: { id: string; title: string; body: string; href: string } | null;
};

export type HomeAlerts = {
  /** At most one: several critical alerts merge into one banner. */
  banner: Alert | null;
  /** Every critical alert behind the banner (for "See details"). */
  critical: Alert[];
  /** Sorted broken > urgent > waiting > upcoming. Home shows 3 + "See all n". */
  todo: Alert[];
  announcement: Alert | null;
  badges: Partial<Record<AlertCard, Alert>>;
};

export const LEAD_WAIT_MS = 24 * 60 * 60 * 1000;
export const DOMAIN_RENEWAL_DAYS = 7;
export const GOOD_NEWS_DAYS = 7;
export const SNOOZE_MS = 24 * 60 * 60 * 1000;
export const TODO_VISIBLE = 3;

/** Kinds a person may snooze: warnings that aren't "Broken". */
const SNOOZABLE = new Set(["lead_waiting", "gbp_update", "domain_renewal", "setup_step", "billing_offer"]);
export const isSnoozable = (alertId: string) => SNOOZABLE.has(alertId.split(":")[0]!);
export const isDismissable = (alertId: string) => alertId.startsWith("new_app:");

const DAY = 24 * 60 * 60 * 1000;

const timeOfDay = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

const hoursWaited = (since: string, now: Date) => Math.max(1, Math.floor((now.getTime() - new Date(since).getTime()) / 3_600_000));

/** "26 hours", "3 days". */
const waited = (since: string, now: Date) => {
  const h = hoursWaited(since, now);
  if (h < 48) return `${h} ${h === 1 ? "hour" : "hours"}`;
  const d = Math.floor(h / 24);
  return `${d} days`;
};

// To do order: broken > urgent > waiting > upcoming.
const RANK: Record<string, number> = {
  billing_offer: 1,
  gbp_update: 1,
  lead_waiting: 2,
  domain_renewal: 3,
  setup_step: 4,
};
const rank = (a: Alert) => (a.tag === "Broken" ? 0 : a.tag === "Urgent" ? 1 : RANK[a.kind] ?? 5);

const hidden = (a: Alert, state: Record<string, AlertState>, now: Date) => {
  const s = state[a.id];
  if (!s) return false;
  if (a.level === "announcement") return s.dismissedAt != null;
  if (a.level === "warning" && isSnoozable(a.id) && s.snoozedUntil) return new Date(s.snoozedUntil).getTime() > now.getTime();
  return false;
};

export function buildHomeAlerts(
  signals: HomeSignals,
  state: Record<string, AlertState> = {},
  now = new Date()
): HomeAlerts {
  const critical: Alert[] = [];
  const todo: Alert[] = [];
  const badges: Partial<Record<AlertCard, Alert>> = {};

  // ─── Critical ─────────────────────────────────────────────────
  if (signals.site?.down) {
    critical.push({
      id: "site_down:site",
      level: "critical",
      kind: "site_down",
      title: "Your website is down",
      body: signals.site.downSince
        ? `Visitors have seen an error page since ${timeOfDay(signals.site.downSince)}. We've been alerted and are working on it.`
        : "Visitors can't open your website right now. We've been alerted and are working on it.",
      action: { label: "See details", href: "/site-monitor" },
    });
  }
  if (signals.paymentFailed) {
    critical.push({
      id: "payment_failed:subscription",
      level: "critical",
      kind: "payment_failed",
      title: "Your payment didn't go through",
      body: "Update your card to keep your plan active.",
      action: { label: "Update card", href: "/settings/plan" },
    });
  }

  // ─── Warnings (To do) ─────────────────────────────────────────
  if (signals.offer) {
    todo.push({
      id: "billing_offer:offer",
      level: "warning",
      kind: "billing_offer",
      title: `Complete billing for your ${signals.offer.planLabel} plan`,
      body: "Your plan is ready. Finish checkout so we can keep working on your site.",
      tag: "Urgent",
      action: { label: "Pay", href: signals.offer.url, external: true },
    });
  }

  const updates = signals.openUpdates ?? [];
  if (updates.length) {
    const first = updates[0]!;
    const left = updates.reduce((n, u) => n + (u.total - u.answered), 0);
    todo.push({
      id: `gbp_update:${updates.map((u) => u.id).join(",")}`,
      level: "warning",
      kind: "gbp_update",
      title: updates.length === 1 ? "Answer 1 update" : `Answer ${updates.length} updates`,
      body: `Questions that help you show up on Google · ${left} left`,
      tag: updates.some((u) => !u.answeredAt) ? "Urgent" : undefined,
      action: {
        label: first.answered > 0 ? "Continue" : "Answer now",
        href: updates.length === 1 ? `/settings/updates/${first.id}` : "/settings/updates",
      },
    });
  }

  for (const lead of signals.waitingLeads ?? []) {
    if (now.getTime() - new Date(lead.since).getTime() < LEAD_WAIT_MS) continue;
    todo.push({
      id: `lead_waiting:${lead.key}`,
      level: "warning",
      kind: "lead_waiting",
      title: `${lead.name?.trim() || "A visitor"} has waited ${waited(lead.since, now)}`,
      body: "A quick reply wins more jobs",
      action: { label: "Reply", href: `/inbox?c=${encodeURIComponent(lead.key)}` },
    });
  }

  const expiry = signals.site?.domainExpiry ? new Date(signals.site.domainExpiry) : null;
  if (expiry && !Number.isNaN(expiry.getTime())) {
    const days = Math.ceil((expiry.getTime() - now.getTime()) / DAY);
    if (days >= 0 && days <= DOMAIN_RENEWAL_DAYS) {
      todo.push({
        id: `domain_renewal:${expiry.toISOString().slice(0, 10)}`,
        level: "warning",
        kind: "domain_renewal",
        title: days === 0 ? "Your domain renews today" : `Your domain renews in ${days} ${days === 1 ? "day" : "days"}`,
        body: `${signals.site?.host ? `${signals.site.host} · ` : ""}make sure your card on file is current`,
        action: { label: "Check", href: "/site-monitor" },
      });
    }
  }

  for (const step of signals.setup ?? []) {
    if (step.done) continue;
    todo.push({
      id: `setup_step:${step.id}`,
      level: "warning",
      kind: "setup_step",
      title: step.title,
      body: step.body,
      action: { label: step.cta ?? "Start", href: step.href, external: step.external },
    });
  }

  // ─── Good news (badges) ───────────────────────────────────────
  // Never on a card that shows a problem: website down, leads waiting.
  const leadsProblem = todo.some((a) => a.kind === "lead_waiting");
  if (
    signals.firstGoogleLeadAt &&
    now.getTime() - new Date(signals.firstGoogleLeadAt).getTime() < GOOD_NEWS_DAYS * DAY &&
    !leadsProblem
  ) {
    badges.leads = {
      id: "first_google_lead:project",
      level: "good",
      kind: "first_google_lead",
      title: "First lead from Google",
      action: null,
      card: "leads",
    };
  }
  if (signals.bestWeek) {
    badges.visitors = {
      id: "best_week:project",
      level: "good",
      kind: "best_week",
      title: "Best week yet",
      action: null,
      card: "visitors",
    };
  }

  // ─── Announcement ─────────────────────────────────────────────
  const app = signals.newApp;
  let announcement: Alert | null = app
    ? {
        id: `new_app:${app.id}`,
        level: "announcement",
        kind: "new_app",
        title: app.title,
        body: app.body,
        action: { label: "See how it works", href: app.href },
      }
    : null;

  const visibleTodo = todo
    .filter((a) => !hidden(a, state, now))
    .map((a, i) => ({ a, i }))
    .sort((x, y) => rank(x.a) - rank(y.a) || x.i - y.i)
    .map(({ a }) => a);
  if (announcement && hidden(announcement, state, now)) announcement = null;

  // One banner at most: two problems at once merge into one.
  const banner: Alert | null =
    critical.length === 0
      ? null
      : critical.length === 1
        ? critical[0]!
        : {
            id: "critical:many",
            level: "critical",
            kind: "many",
            title: `${critical.length} problems need attention`,
            body: critical.map((c) => c.title).join(" · "),
            action: { label: "See details", href: critical[0]!.action!.href },
          };

  return { banner, critical, todo: visibleTodo, announcement, badges };
}

/**
 * Best week yet: the last 7 days' visitors beat every earlier 7-day window,
 * with at least 4 earlier weeks of data so a new site doesn't win by default.
 * `daily` = visitors per day, oldest first, today last.
 */
export function bestWeek(daily: number[]): boolean {
  if (daily.length < 35) return false;
  const sum = (from: number) => daily.slice(from, from + 7).reduce((n, v) => n + v, 0);
  const last = sum(daily.length - 7);
  if (last <= 0) return false;
  // Start at the first day with traffic so empty months before GA was added don't count as weeks.
  const start = daily.findIndex((v) => v > 0);
  if (daily.length - 7 - start < 28) return false;
  for (let i = start; i + 7 <= daily.length - 7; i++) if (sum(i) >= last) return false;
  return true;
}
