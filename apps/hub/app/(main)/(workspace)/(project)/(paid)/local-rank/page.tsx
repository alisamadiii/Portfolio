"use client";

import { DocumentTitle } from "@/components/document-title";
import { LocalRankPage } from "@/components/local-rank/local-rank-page";

export default function ProjectLocalRankPage() {
  return (
    <>
      <DocumentTitle title="Local Rank" />
      <LocalRankPage />
    </>
  );
}
