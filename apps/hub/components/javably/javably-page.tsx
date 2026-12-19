"use client";

import type { ReactNode } from "react";
import { ArrowUpRight, Check, History, MessageSquareText, ShieldCheck, Sparkles, Star } from "lucide-react";

import { useCurrentUser } from "@workspace/auth/hooks/use-user";

import { DocumentTitle } from "@/components/document-title";
import { JavablyTile } from "@/components/ds/brand-logos";
import { PageHeader } from "@/components/ds/layout/page-header";
import { Badge } from "@/components/ds/ui/badge";
import { ButtonAnchor } from "@/components/ds/ui/button";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { APP_URL, SIGNUP_URL } from "@/components/javably/links";
import { useProjectId } from "@/hooks/use-repo";
import { track } from "@/lib/posthog";

/**
 * Javably intro: what it is, who made it, that Client Hub customers get the
 * Single plan free, and links to sign-up. Shown by /javably (javably-frame.tsx)
 * only when Javably can't be opened inside the hub (not configured, or the
 * account couldn't be set up). No data of its own, no plan gate.
 */
const SUPPORT_EMAIL = "a@alisamadii.com";

const FEATURES: { icon: ReactNode; title: string; text: string }[] = [
  {
    icon: <History className="size-4" />,
    title: "Every review you ever got",
    text: "Javably connects to your Google Business Profile and brings in your whole review history, not only the new ones. Old reviews nobody answered get a reply too.",
  },
  {
    icon: <Sparkles className="size-4" />,
    title: "Replies in your voice",
    text: "Each review gets a draft written the way you talk, with the details the customer mentioned. You set the tone and sign-off once.",
  },
  {
    icon: <ShieldCheck className="size-4" />,
    title: "You stay in control",
    text: "Pick which star ratings post on their own. Reviews with 1 to 3 stars always wait for your approval, and nothing posts without a rule you set or a click from you.",
  },
  {
    icon: <Star className="size-4" />,
    title: "Reviews on your website",
    text: "A reviews widget for your site and a shareable review page, plus a QR and print kit for the counter.",
  },
  {
    icon: <MessageSquareText className="size-4" />,
    title: "Alerts and a weekly summary",
    text: "An email when a new review comes in and a weekly summary of your rating, so you never miss one.",
  },
];

const STEPS = [
  "Sign up on Javably with the email you use here, so we can match your account.",
  "Press Continue with Google and pick your business listing. Javably imports every review right away.",
  "Set your reply rules and tone. Drafts for the old unanswered reviews are waiting the same day.",
];

export function JavablyIntro({ notice }: { notice?: string }) {
  const projectId = useProjectId();
  const email = useCurrentUser().data?.user?.email ?? null;

  return (
    <>
      <DocumentTitle title="Javably" />
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            <JavablyTile className="size-9 shrink-0" />
            Javably
          </span>
        }
        pill={<Badge tone="coral">Free with your plan</Badge>}
        description="Your Google reviews moved to Javably, a reviews app made by Ali Samadi. It answers every review in your voice and shows the best ones on your website."
        actions={
          <ButtonAnchor
            variant="primary"
            href={SIGNUP_URL}
            target="_blank"
            rel="noopener noreferrer"
            trailingIcon={<ArrowUpRight className="size-4" />}
            onClick={() => {
              if (projectId) track("javably_signup_clicked", { project_id: projectId });
            }}
          >
            Sign up on Javably
          </ButtonAnchor>
        }
      />

      {notice && (
        <p role="status" className="rounded-card border border-line bg-warning-soft px-4 py-3 text-[13px] text-warning-text">
          {notice}
        </p>
      )}

      <Card>
        <CardHeader title="What Javably does" divided />
        <ul className="divide-y divide-divider">
          {FEATURES.map((f) => (
            <li key={f.title} className="flex items-start gap-4 px-6 py-4">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[8px] bg-coral-soft text-coral-deep">
                {f.icon}
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium text-ink">{f.title}</span>
                <span className="text-[13px] leading-relaxed text-dim">{f.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Free with your Client Hub plan" divided />
          <div className="flex flex-col gap-3 px-6 py-5 text-sm leading-relaxed text-ink">
            <p>
              Javably is a separate app with its own plans. As a Client Hub customer you get the{" "}
              <span className="font-medium">Single plan</span> (one business location) at no cost for as long as
              your website plan here is active. No card, no trial clock.
            </p>
            <ul className="flex flex-col gap-2">
              {STEPS.map((step, i) => (
                <li key={step} className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-tile text-[12px] font-semibold text-ink-3">
                    {i + 1}
                  </span>
                  <span className="text-[13px] leading-relaxed text-dim">{step}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-col gap-1 rounded-inner border border-line bg-canvas px-4 py-3">
              <span className="text-[13px] text-dim">Use this email when you sign up</span>
              <span className="text-sm font-medium text-ink [overflow-wrap:anywhere]">{email ?? "—"}</span>
            </div>
            <p className="text-[13px] leading-relaxed text-dim">
              Ali turns the free plan on after you sign up, usually within a day; until then Javably runs as a
              free trial, so nothing is blocked. Need more locations? Growth and Unlimited are available on
              Javably at its normal prices.
            </p>
          </div>
        </Card>

        <Card>
          <CardHeader title="Who made it" divided />
          <div className="flex flex-col gap-3 px-6 py-5 text-sm leading-relaxed text-ink">
            <p>
              Javably is built by Ali Samadi, the same person behind this Client Hub and Ali Samadi Agency. It is
              a product of Ali Samadii LLC, so your reviews and your Google connection stay with the team you
              already work with.
            </p>
            <ul className="flex flex-col gap-2 text-[13px] text-dim">
              {[
                "The same sign-in style: Google or email, nothing new to learn.",
                "Your Google connection is yours. Disconnect it in Javably any time.",
                `Questions go to the same place as always: ${SUPPORT_EMAIL}.`,
              ].map((line) => (
                <li key={line} className="flex items-start gap-2">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-coral-deep" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2 pt-1">
              <ButtonAnchor
                variant="primary"
                href={SIGNUP_URL}
                target="_blank"
                rel="noopener noreferrer"
                trailingIcon={<ArrowUpRight className="size-4" />}
                onClick={() => {
                  if (projectId) track("javably_signup_clicked", { project_id: projectId });
                }}
              >
                Sign up on Javably
              </ButtonAnchor>
              <ButtonAnchor variant="outline" href={APP_URL} target="_blank" rel="noopener noreferrer">
                I already have an account
              </ButtonAnchor>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
