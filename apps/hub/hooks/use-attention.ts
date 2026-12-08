"use client";

import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";
import { roleAtLeast } from "@workspace/trpc/lib/authz-shared";

import { BUSINESS_STEPS } from "@/components/agency/business-info-config";
import { doneCount, stepStatuses } from "@/components/agency/business-info/status";
import { useProject } from "@/hooks/use-project";
import { useProjectId } from "@/hooks/use-repo";

export type AttentionItem = {
  id: "billing" | "updates" | "business-info";
  title: string;
  detail: string;
  href: string;
  cta: string;
  /** Off-site link (Stripe checkout). */
  external?: boolean;
  urgent?: boolean;
};

const BAD_STATUSES = new Set(["past_due", "unpaid", "incomplete"]);

/**
 * What the client still has to do on this project: open Updates, unfinished
 * business info, billing. Drives Home's "Needs your attention" card and the
 * sidebar counts, so both always agree. Each item only shows to roles that
 * can act on it. Every source is a DB-backed query Home already uses.
 */
export function useAttention() {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const project = useProject();
  // role null = admin / not a collaborator row (same rule as the sidebar).
  const role = project?.role ?? null;
  const fullAccess = role == null || role === "full-access";
  const canAnswer = role == null || roleAtLeast(role, "content-editor");
  const canBill = project?.ownerOrAdmin ?? false;
  const on = Boolean(projectId && project);

  const updates = useQuery(
    trpc.clientUpdates.list.queryOptions({ projectId }, { enabled: on && canAnswer })
  );
  const info = useQuery(
    trpc.agency.businessInfo.get.queryOptions({ projectId }, { enabled: on && fullAccess })
  );
  const campaigns = useQuery(
    trpc.agency.campaigns.list.queryOptions({ projectId }, { enabled: on && fullAccess })
  );
  const offer = useQuery(trpc.cms.subscription.offer.queryOptions({ projectId }, { enabled: on && canBill }));
  const subscription = useQuery(
    trpc.cms.subscription.getProject.queryOptions({ projectId }, { enabled: on && canBill })
  );
  // Inbox: contacts and website chats waiting for a person.
  const inbox = useQuery(
    trpc.inbox.attention.queryOptions({ projectId }, { enabled: on && canAnswer, retry: false, refetchInterval: 60_000 })
  );

  const items: AttentionItem[] = [];
  const counts: Record<string, number> = {};

  if (offer.data) {
    items.push({
      id: "billing",
      title: `Complete billing for your ${offer.data.planLabel} plan`,
      detail: "Your plan is ready. Finish checkout so we can keep working on your site.",
      href: offer.data.url,
      cta: "Complete billing",
      external: true,
      urgent: true,
    });
    counts.billing = 1;
  } else if (subscription.data?.subscription && BAD_STATUSES.has(subscription.data.subscription.status)) {
    items.push({
      id: "billing",
      title: "Your last payment didn't go through",
      detail: "Update your payment method to keep your plan active.",
      href: "/settings/plan",
      cta: "Fix billing",
      urgent: true,
    });
    counts.billing = 1;
  }

  const open = (updates.data ?? []).filter((u) => !u.done);
  if (open.length) {
    const first = open[0]!;
    const left = open.reduce((n, u) => n + (u.total - u.answered), 0);
    items.push({
      id: "updates",
      title: open.length === 1 ? "1 update needs your answers" : `${open.length} updates need your answers`,
      detail:
        open.length === 1
          ? `${first.title}: ${left} ${left === 1 ? "question" : "questions"} left.`
          : `${left} questions left, starting with ${first.title}.`,
      href: open.length === 1 ? `/settings/updates/${first.id}` : "/settings/updates",
      cta: first.answered > 0 ? "Continue" : "Answer now",
      urgent: open.some((u) => !u.answeredAt),
    });
    counts.updates = open.length;
  }

  if (info.data && campaigns.data) {
    const done = doneCount(stepStatuses(info.data, campaigns.data, project?.name));
    const left = BUSINESS_STEPS.length - done;
    if (left > 0) {
      items.push({
        id: "business-info",
        title: "Finish your business info",
        detail: `${done} of ${BUSINESS_STEPS.length} sections done. We use it to write your pages and ads.`,
        href: "/settings/business-info",
        cta: done > 0 ? "Continue" : "Start",
      });
      counts["business-info"] = left;
    }
  }

  if (inbox.data?.needsReply) counts.inbox = inbox.data.needsReply;

  return { items, counts };
}
