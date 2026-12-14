"use client";

import { DocumentTitle } from "@/components/document-title";
import { RankingPage } from "@/components/ranking/ranking-page";

// Ranking (2026-12-13, replaced the /seo guide): the tracked Local SEO checklist.
export default function ProjectRankingPage() {
  return (
    <>
      <DocumentTitle title="Ranking" />
      <RankingPage />
    </>
  );
}
