// Every notification the hub sends, one builder per variation. The real
// emitters and the admin tester (admin › Users › Notifications) both build
// from here, so a test send looks exactly like the real thing. `sample` is
// fake data for the tester only. Pure.
//
//   void notify({ projectId }, notificationTemplates["lead.form"].build({ ... }));
//
// Adding a variation = one entry; its icon comes from the family before the
// dot (types.ts).

export type NotifyInput = {
  type: string;
  title: string;
  body?: string | null;
  /** Shown instead of the type icon / project letter (logo, avatar, photo). */
  imageUrl?: string | null;
  /** Hub path opened on click; for a project notification, inside that project. */
  href?: string | null;
  data?: Record<string, unknown> | null;
  /** Same key again for the same user is ignored (webhook retries, re-runs). */
  dedupeKey?: string | null;
};

type Template<P> = { label: string; sample: P; build: (p: P) => NotifyInput };

const template = <P>(type: string, label: string, sample: NoInfer<P>, build: (p: P) => Omit<NotifyInput, "type">): Template<P> => ({
  label,
  sample,
  build: (p) => ({ type, ...build(p) }),
});

const money = (cents: number, currency = "usd") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

const stars = (rating: number | null | undefined) => (rating ? `${rating}★` : null);

export const notificationTemplates = {
  // ─── Leads + chat ──────────────────────────────────────────────
  "lead.form": template(
    "lead.form",
    "New lead (form)",
    { who: "Sam Carter", message: "Do you service Riverside? Need a quote this week.", channel: "Website", site: "example.com", leadId: 101 },
    (p: { who: string; message: string | null; channel: string; site: string; leadId: number }) => ({
      title: `New lead: ${p.who}`,
      body: p.message ?? `${p.channel} form on ${p.site}`,
      href: `/inbox?c=lead-${p.leadId}`,
      data: { leadId: p.leadId },
      dedupeKey: `lead:${p.leadId}`,
    })
  ),
  "lead.repeat": template(
    "lead.repeat",
    "Repeat form from a contact",
    { who: "Sam Carter", message: "Following up on my quote.", channel: "Website", site: "example.com", leadId: 101 },
    (p: { who: string; message: string | null; channel: string; site: string; leadId: number }) => ({
      title: `${p.who} sent another form`,
      body: p.message ?? `${p.channel} form on ${p.site}`,
      href: `/inbox?c=lead-${p.leadId}`,
      data: { leadId: p.leadId },
    })
  ),
  "lead.chat": template(
    "lead.chat",
    "New lead (AI chat)",
    { who: "Sam Carter", leadId: 101, conversationId: "00000000-0000-0000-0000-000000000000" },
    (p: { who: string | null; leadId: number; conversationId: string }) => ({
      title: `New lead from chat: ${p.who ?? "a visitor"}`,
      href: `/inbox?c=lead-${p.leadId}`,
      data: { leadId: p.leadId, conversationId: p.conversationId },
      dedupeKey: `lead:${p.leadId}`,
    })
  ),
  "chat.handoff": template(
    "chat.handoff",
    "Chat needs a person",
    { who: "Sam Carter", reason: "Asked to talk to a person about pricing.", leadId: 101 as number | null, conversationId: "00000000-0000-0000-0000-000000000000" },
    (p: { who: string | null; reason: string; leadId: number | null; conversationId: string }) => ({
      title: `${p.who ?? "A visitor"} is waiting in your website chat`,
      body: p.reason,
      href: `/inbox?c=${p.leadId ? `lead-${p.leadId}` : `chat-${p.conversationId}`}`,
      data: { conversationId: p.conversationId },
      dedupeKey: `handoff:${p.conversationId}`,
    })
  ),

  // ─── Billing ───────────────────────────────────────────────────
  "billing.started": template(
    "billing.started",
    "Plan started",
    { subscriptionId: "sub_test", plan: "Website plan", amountCents: 2500, currency: "usd" },
    (p: { subscriptionId: string; plan: string; amountCents: number | null; currency: string }) => ({
      title: `${p.plan} is active`,
      body: p.amountCents ? `${money(p.amountCents, p.currency)} a month. Thanks for subscribing.` : "Thanks for subscribing.",
      href: "/settings/plan",
      dedupeKey: `sub:${p.subscriptionId}:active`,
    })
  ),
  "billing.cancel_scheduled": template(
    "billing.cancel_scheduled",
    "Plan set to cancel",
    { subscriptionId: "sub_test", plan: "Website plan", endsAt: "2027-01-07T00:00:00.000Z" },
    (p: { subscriptionId: string; plan: string; endsAt: string | null }) => ({
      title: `${p.plan} will cancel`,
      body: p.endsAt ? `It stays active until ${new Date(p.endsAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.` : null,
      href: "/settings/plan",
      dedupeKey: `sub:${p.subscriptionId}:cancel_at_period_end`,
    })
  ),
  "billing.canceled": template(
    "billing.canceled",
    "Plan canceled",
    { subscriptionId: "sub_test", plan: "Website plan" },
    (p: { subscriptionId: string; plan: string }) => ({
      title: `${p.plan} was canceled`,
      body: "Paid features are off for this site. You can subscribe again from Billing.",
      href: "/settings/plan",
      dedupeKey: `sub:${p.subscriptionId}:canceled`,
    })
  ),
  "billing.failed": template(
    "billing.failed",
    "Payment failed",
    { subscriptionId: "sub_test", plan: "Website plan" },
    (p: { subscriptionId: string; plan: string }) => ({
      title: "Payment failed",
      body: `We couldn't charge the card for ${p.plan}. Update the payment method to keep it active.`,
      href: "/settings/plan",
      dedupeKey: `sub:${p.subscriptionId}:past_due`,
    })
  ),
  "billing.paid": template(
    "billing.paid",
    "Renewal paid",
    { invoiceId: "in_test", amountCents: 2500, currency: "usd" },
    (p: { invoiceId: string; amountCents: number; currency: string }) => ({
      title: `Payment received: ${money(p.amountCents, p.currency)}`,
      body: "Your plan renewed.",
      href: "/settings/plan",
      dedupeKey: `invoice:${p.invoiceId}:paid`,
    })
  ),
  "billing.invoice": template(
    "billing.invoice",
    "Purchase paid (account)",
    { invoiceId: "in_test", amountCents: 69900, currency: "usd", number: "A1B2-0001" as string | null },
    (p: { invoiceId: string; amountCents: number; currency: string; number: string | null }) => ({
      title: `Payment received: ${money(p.amountCents, p.currency)}`,
      body: p.number ? `Invoice ${p.number}` : null,
      href: "/account/billing",
      dedupeKey: `invoice:${p.invoiceId}`,
    })
  ),

  // ─── Reviews ───────────────────────────────────────────────────
  "review.new": template(
    "review.new",
    "New Google reviews",
    { count: 3, latestAuthor: "Sam Carter" as string | null, latestRating: 5 as number | null, firstId: "00000000-0000-0000-0000-000000000000" },
    (p: { count: number; latestAuthor: string | null; latestRating: number | null; firstId: string }) => ({
      title: p.count === 1 ? "New Google review" : `${p.count} new Google reviews`,
      body: [p.latestAuthor, stars(p.latestRating)].filter(Boolean).join(", ") || null,
      href: "/google",
      dedupeKey: `reviews:${p.firstId}`,
    })
  ),
  "review.reply_pending": template(
    "review.reply_pending",
    "AI reply needs approval",
    { replyId: 1, reviewer: "Sam Carter" as string | null, rating: 4 as number | null, draft: "Thanks Sam, glad the team took care of you!" },
    (p: { replyId: number | string; reviewer: string | null; rating: number | null; draft: string | null }) => ({
      title: `Approve the reply to ${p.reviewer ?? "a review"}${p.rating ? ` (${stars(p.rating)})` : ""}`,
      body: p.draft,
      href: "/google?f=needs_ok",
      dedupeKey: `review-ai:${p.replyId}:awaiting`,
    })
  ),
  "review.reply_posted": template(
    "review.reply_posted",
    "AI reply posted",
    { replyId: 1, reviewer: "Sam Carter" as string | null, rating: 5 as number | null, reply: "Thanks Sam, see you next time!" },
    (p: { replyId: number | string; reviewer: string | null; rating: number | null; reply: string | null }) => ({
      title: `Replied to ${p.reviewer ?? "a review"}${p.rating ? ` (${stars(p.rating)})` : ""}`,
      body: p.reply,
      href: "/google?f=replied",
      dedupeKey: `review-ai:${p.replyId}:posted`,
    })
  ),
  "review.reply_failed": template(
    "review.reply_failed",
    "AI reply failed",
    { replyId: 1, reviewer: "Sam Carter" as string | null },
    (p: { replyId: number | string; reviewer: string | null }) => ({
      title: `Couldn't write a reply to ${p.reviewer ?? "a review"}`,
      body: "Open Google to write it yourself or try again.",
      href: "/google?f=needs_ok",
      dedupeKey: `review-ai:${p.replyId}:failed`,
    })
  ),
  "review.error": template(
    "review.error",
    "Google sync paused",
    { projectId: "00000000-0000-0000-0000-000000000000", day: "2026-12-07" },
    (p: { projectId: string; day: string }) => ({
      title: "We can't reach your Google profile",
      body: "Reconnect Google so new reviews and replies keep coming.",
      href: "/google/settings",
      dedupeKey: `reviews-ai-err:${p.projectId}:${p.day}`,
    })
  ),

  // ─── Publish + usage ───────────────────────────────────────────
  "publish.done": template(
    "publish.done",
    "Site published",
    { sessionId: "test-session", by: "Sam Carter" as string | null },
    (p: { sessionId: string; by: string | null }) => ({
      title: `Site published${p.by ? ` by ${p.by}` : ""}`,
      body: "The changes are going live now.",
      href: "/website",
      dedupeKey: `publish:${p.sessionId}`,
    })
  ),
  "usage.chat_warning": template(
    "usage.chat_warning",
    "Chat usage at 80%",
    { projectId: "00000000-0000-0000-0000-000000000000", used: 80, limit: 100, day: "2026-12-07" },
    (p: { projectId: string; used: number; limit: number; day: string }) => ({
      title: "Website chat is at 80% of today's limit",
      body: `${p.used} of ${p.limit} conversations used. It resets at midnight UTC.`,
      href: "/settings/plan",
      dedupeKey: `chat-warn:${p.projectId}:${p.day}`,
    })
  ),
  "usage.chat_cap": template(
    "usage.chat_cap",
    "Chat limit reached",
    { projectId: "00000000-0000-0000-0000-000000000000", limit: 100, day: "2026-12-07" },
    (p: { projectId: string; limit: number; day: string }) => ({
      title: "Website chat hit today's limit",
      body: `All ${p.limit} conversations are used; new visitors can't start a chat until midnight UTC.`,
      href: "/settings/plan",
      dedupeKey: `chat-cap:${p.projectId}:${p.day}`,
    })
  ),
  "usage.edits_warning": template(
    "usage.edits_warning",
    "AI edits at 80%",
    { projectId: "00000000-0000-0000-0000-000000000000", used: 48, limit: 60, period: "2026-12" },
    (p: { projectId: string; used: number; limit: number; period: string }) => ({
      title: "AI edits are at 80% of your limit",
      body: `${p.used} of ${p.limit} edits used.`,
      href: "/settings/plan",
      dedupeKey: `edits-warn:${p.projectId}:${p.period}`,
    })
  ),
  "usage.edits_cap": template(
    "usage.edits_cap",
    "AI edit limit reached",
    { projectId: "00000000-0000-0000-0000-000000000000", limit: 60, period: "2026-12" },
    (p: { projectId: string; limit: number; period: string }) => ({
      title: "AI edits hit the limit",
      body: `All ${p.limit} edits are used. Upgrade or wait for the reset.`,
      href: "/settings/plan",
      dedupeKey: `edits-full:${p.projectId}:${p.period}`,
    })
  ),

  // ─── Team ──────────────────────────────────────────────────────
  "team.joined": template(
    "team.joined",
    "Member joined",
    { projectId: "00000000-0000-0000-0000-000000000000", userId: "test-user", who: "Sam Carter" },
    (p: { projectId: string; userId: string; who: string }) => ({
      title: `${p.who} joined the team`,
      href: "/settings/members",
      dedupeKey: `member-joined:${p.projectId}:${p.userId}`,
    })
  ),
  "team.added": template(
    "team.added",
    "You were added to a site",
    { projectId: "00000000-0000-0000-0000-000000000000", userId: "test-user", site: "Example Plumbing", by: "Ali Samadi" as string | null },
    (p: { projectId: string; userId: string; site: string; by: string | null }) => ({
      title: `You were added to ${p.site}`,
      body: p.by ? `${p.by} gave you access.` : null,
      href: "/",
      dedupeKey: `collab-added:${p.projectId}:${p.userId}`,
    })
  ),
  "team.removed": template(
    "team.removed",
    "You were removed from a site",
    { collaboratorId: 1, site: "Example Plumbing" },
    (p: { collaboratorId: number; site: string }) => ({
      title: `You no longer have access to ${p.site}`,
      href: "/sites",
      dedupeKey: `collab-removed:${p.collaboratorId}`,
    })
  ),
  "team.owner": template(
    "team.owner",
    "Owner changed",
    { projectId: "00000000-0000-0000-0000-000000000000", newOwnerId: "test-user", who: "Sam Carter" },
    (p: { projectId: string; newOwnerId: string; who: string }) => ({
      title: `${p.who} is now the owner`,
      href: "/settings/members",
      dedupeKey: `owner:${p.projectId}:${p.newOwnerId}`,
    })
  ),

  // ─── Orders ────────────────────────────────────────────────────
  "order.uber": template(
    "order.uber",
    "New Uber Eats order",
    { orderId: "test-order", customer: "Sam" as string | null, totalCents: 3450 as number | null, currency: "usd" },
    (p: { orderId: string; customer: string | null; totalCents: number | null; currency: string }) => ({
      title: `New Uber Eats order${p.customer ? ` from ${p.customer}` : ""}`,
      body: p.totalCents != null ? money(p.totalCents, p.currency) : null,
      href: "/orders/uber-eats",
      dedupeKey: `order:uber:${p.orderId}`,
    })
  ),
  "order.grubhub": template(
    "order.grubhub",
    "New Grubhub order",
    { orderId: "test-order", customer: "Sam" as string | null, totalCents: 2875 as number | null, currency: "usd" },
    (p: { orderId: string; customer: string | null; totalCents: number | null; currency: string }) => ({
      title: `New Grubhub order${p.customer ? ` from ${p.customer}` : ""}`,
      body: p.totalCents != null ? money(p.totalCents, p.currency) : null,
      href: "/orders/grubhub",
      dedupeKey: `order:grubhub:${p.orderId}`,
    })
  ),

  // ─── Client updates ────────────────────────────────────────────
  "update.reminder": template(
    "update.reminder",
    "Update reminder",
    { updateId: "00000000-0000-0000-0000-000000000000", title: "Questions to move you up on Google", answered: 0, total: 41 },
    (p: { updateId: string; title: string; answered: number; total: number }) => ({
      title: `Reminder: ${p.title}`,
      body: p.total > 0 ? `${p.answered} of ${p.total} answered. Answer what you can and save.` : null,
      href: `/settings/updates/${p.updateId}`,
    })
  ),

  // ─── Test ──────────────────────────────────────────────────────
  test: template("test", "Test", {}, (_p: Record<string, never>) => ({
    title: "Test notification",
    body: "If you heard a chime, sound works.",
    href: "/",
  })),
};

export type NotificationTemplateKey = keyof typeof notificationTemplates;

/** Builds a variation from its sample (the admin tester). */
export const sampleNotification = (key: NotificationTemplateKey): NotifyInput => {
  const t = notificationTemplates[key] as Template<unknown>;
  return t.build(t.sample);
};
