import { useState } from "react";
import { Check, Copy, Loader2, Sparkles } from "lucide-react";

import { Button } from "../components/ds/button";
import { Card, CardHeader } from "../components/ds/card";
import { Field, Input, Textarea } from "../components/ds/field";
import { UnderlineTabs } from "../components/ds/tabs";
import { ask } from "../lib/ai";
import type { Place } from "../lib/google/place";
import type { AuditRecord } from "../lib/storage";
import { PageHeader } from "./shell";

const STYLE =
  "Write in plain, specific language a local customer would use. No hype words (amazing, top-notch, unparalleled), no em dashes, no emoji, no hashtags. Never invent facts, prices, awards, years or claims that are not in the profile data.";

function profileBlock(p: Place) {
  return JSON.stringify(
    {
      name: p.name,
      categories: p.categories,
      address: p.address,
      phone: p.phone,
      website: p.website,
      rating: p.rating,
      reviews: p.reviewCount,
      claimed: p.claimed,
      hours: p.hours,
      attributes: p.attributes,
    },
    null,
    2
  );
}

type Tool = {
  id: string;
  label: string;
  intro: string;
  input?: { label: string; placeholder: string; multiline?: boolean };
  run: (p: Place, input: string) => Promise<string>;
};

const TOOLS: Tool[] = [
  {
    id: "audit",
    label: "AI audit",
    intro: "A prioritized list of what to fix on this profile, based on the profile data.",
    run: (p) =>
      ask(
        `You are a local SEO specialist auditing a Google Business Profile. ${STYLE}`,
        `Profile data (from Google Maps):\n${profileBlock(p)}\n\nGive the 6 to 10 most valuable fixes, most important first. For each: one line on what to change and one line on why it helps ranking or calls. Cover categories (missing relevant secondaries, primary choice), name, hours, website, reviews volume and rating, attributes, and anything missing. Plain numbered list.`
      ),
  },
  {
    id: "description",
    label: "Description",
    intro: "A business description for the profile (max 750 characters).",
    input: { label: "Anything to include (optional)", placeholder: "Family owned since 2009, Spanish spoken, free consultations" },
    run: (p, extra) =>
      ask(
        `You write Google Business Profile descriptions. ${STYLE} Hard limit: 750 characters. No URLs or phone numbers (Google rejects them).`,
        `Profile:\n${profileBlock(p)}\n\nOwner notes: ${extra || "none"}\n\nWrite one description. Put the primary category and city in the first sentence. Mention the main services naturally. Return only the description.`
      ),
  },
  {
    id: "post",
    label: "Post",
    intro: "A Google post (update) for this business.",
    input: { label: "What the post is about", placeholder: "Holiday hours, new teeth whitening offer…" },
    run: (p, topic) =>
      ask(
        `You write Google Business Profile posts. ${STYLE} 100 to 250 words. End with a clear call to action.`,
        `Profile:\n${profileBlock(p)}\n\nTopic: ${topic || "a helpful seasonal tip related to the primary category"}\n\nWrite the post, then on a new line "Button: <Call now | Book | Learn more>".`
      ),
  },
  {
    id: "qa",
    label: "Q&A",
    intro: "Questions customers ask, with owner answers, to seed the profile's Q&A.",
    run: (p) =>
      ask(
        `You write Google Business Profile Q&A. ${STYLE} Answers under 60 words. If the answer depends on facts not in the data, say "Call us at <phone> to check" instead of guessing.`,
        `Profile:\n${profileBlock(p)}\n\nWrite 8 questions real customers of this kind of business ask, each with an owner answer. Format:\nQ: …\nA: …`
      ),
  },
  {
    id: "reply",
    label: "Review reply",
    intro: "A reply to a review, in the owner's voice.",
    input: { label: "Paste the review", placeholder: "5 stars. Dr. Smith was great with my kids…", multiline: true },
    run: (p, review) =>
      ask(
        `You reply to Google reviews as the business owner. ${STYLE} Under 80 words. Thank them by first name if given. For negative reviews: apologize once, no excuses, invite them to call. Mention the service and city once if natural.`,
        `Business: ${p.name} (${p.categories[0] ?? ""}, ${p.addressLines[1] ?? ""})\n\nReview:\n${review}\n\nReturn only the reply.`
      ),
  },
  {
    id: "visibility",
    label: "AI visibility",
    intro: "Asks the model which businesses it would recommend for this category and city, and whether this one comes up. A rough signal of how AI assistants see the business, not a ranking.",
    run: async (p) => {
      const city = p.addressLines[1] ?? p.address ?? "";
      const q = `What are the best ${p.categories[0] ?? "businesses"} in ${city}? List up to 10 by name.`;
      const answer = await ask("Answer like a helpful assistant recommending local businesses. Only list real businesses you know.", q, 800);
      const hit = answer.toLowerCase().includes(p.name.toLowerCase().split(/[-|(]/)[0]!.trim());
      return `Question: ${q}\n\n${answer}\n\n${hit ? `${p.name} was mentioned.` : `${p.name} was not mentioned.`}`;
    },
  },
];

export function AiReport({ rec }: { rec: AuditRecord }) {
  const p = rec.place!;
  const [tab, setTab] = useState("audit");
  const [input, setInput] = useState("");
  const [out, setOut] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const tool = TOOLS.find((t) => t.id === tab)!;
  const text = out[tab];

  async function run() {
    setBusy(true);
    setErr(null);
    try {
      const r = await tool.run(p, input);
      setOut((o) => ({ ...o, [tab]: r }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title={p.name} suffix="AI tools" />
      <UnderlineTabs label="AI tools" value={tab} onChange={(t) => (setTab(t), setInput(""), setErr(null))} items={TOOLS.map((t) => ({ id: t.id, label: t.label }))} />
      <Card>
        <CardHeader title={tool.label} divided />
        <div className="flex flex-col gap-4 px-6 py-5">
          <p className="text-[13px] text-dim">{tool.intro}</p>
          {tool.input && (
            <Field label={tool.input.label}>
              {tool.input.multiline ? (
                <Textarea value={input} onChange={(e) => setInput(e.target.value)} placeholder={tool.input.placeholder} rows={5} />
              ) : (
                <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder={tool.input.placeholder} />
              )}
            </Field>
          )}
          <div className="flex items-center gap-2">
            <Button variant="primary" disabled={busy || (tool.id === "reply" && !input.trim())} onClick={run} icon={busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}>
              {text ? "Write again" : "Write"}
            </Button>
            {err && (
              <span className="text-[13px] text-danger">
                {err} {err.includes("Settings") && <a href="#/settings" className="text-coral-text underline">Open Settings</a>}
              </span>
            )}
          </div>
          {text && (
            <div className="relative rounded-inner border border-ai-line bg-ai-soft px-5 py-4">
              <button
                type="button"
                aria-label="Copy"
                onClick={async () => {
                  await navigator.clipboard.writeText(text);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1200);
                }}
                className="absolute right-2 top-2 inline-flex size-8 items-center justify-center rounded-control text-ink-3 hover:bg-hover"
              >
                {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
              </button>
              <pre className="whitespace-pre-wrap pr-8 font-sans text-sm leading-relaxed text-ink">{text}</pre>
              {tool.id === "description" && <div className="mt-2 text-xs text-dim">{text.length} / 750 characters</div>}
            </div>
          )}
        </div>
      </Card>
    </>
  );
}
