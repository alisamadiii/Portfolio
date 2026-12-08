"use client";

import { AiPromptBlock, CopyBlock } from "@/components/agency/install-snippet";
import { Card, CardHeader } from "@/components/ds/ui/card";
import { useProjectId } from "@/hooks/use-repo";
import { reviewsPrompt } from "@/lib/embed-prompts";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.alisamadii.com").replace(/\/$/, "");

const EXAMPLE_MARKUP = `<p><span data-reviews-rating></span> stars from <span data-reviews-count></span> Google reviews</p>
<div class="reviews">
  <template data-review-template>
    <figure>
      <span data-review="stars"></span>
      <p data-review="text"></p>
      <figcaption><span data-review="author"></span>, <time data-review="date"></time></figcaption>
    </figure>
  </template>
</div>
<a data-reviews-write>Leave us a review</a>`;

// For whoever maintains the site's code: one tag + plain markup, no keys.
export function InstallCard() {
  const projectId = useProjectId();
  const snippet = `<script src="${API_URL}/reviews.js" data-key="${projectId}" defer></script>`;
  return (
    <Card className="text-sm">
      <CardHeader title="Add reviews to your website" divided />
      <div className="space-y-3 px-6 py-5">
        <p className="text-dim">
          <span className="font-medium text-ink">1. Add this tag to the page.</span> It only works on your
          own website&apos;s domains.
        </p>
        <CopyBlock code={snippet} />
        <p className="text-dim">
          <span className="font-medium text-ink">2. Mark where reviews go.</span> Each review is a copy of
          the template, styled however you like.
        </p>
        <CopyBlock code={EXAMPLE_MARKUP} />
        <p className="text-dim">
          Other fields: <code>data-review=&quot;photo&quot;</code> on an <code>&lt;img&gt;</code>,{" "}
          <code>data-review=&quot;reply&quot;</code> for your reply, <code>data-review=&quot;link&quot;</code> on
          an <code>&lt;a&gt;</code> to the review on Google. <code>data-limit=&quot;6&quot;</code> on the script
          loads fewer reviews.
        </p>
        <AiPromptBlock prompt={reviewsPrompt({ apiUrl: API_URL, projectId })} />
      </div>
    </Card>
  );
}
