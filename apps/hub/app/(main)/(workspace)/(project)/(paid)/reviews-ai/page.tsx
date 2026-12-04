"use client";

import { DocumentTitle } from "@/components/document-title";
import { ReviewsAiPage } from "@/components/reviews-ai/reviews-ai-page";

export default function ProjectReviewsAiPage() {
  return (
    <>
      <DocumentTitle title="Review replies" />
      <ReviewsAiPage />
    </>
  );
}
