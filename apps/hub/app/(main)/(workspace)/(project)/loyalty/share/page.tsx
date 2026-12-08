"use client";

import { DocumentTitle } from "@/components/document-title";
import { LoyaltyPage } from "@/components/loyalty/loyalty-page";

export default function Page() {
  return (
    <>
      <DocumentTitle title="Share loyalty card" />
      <LoyaltyPage tab="share" />
    </>
  );
}
