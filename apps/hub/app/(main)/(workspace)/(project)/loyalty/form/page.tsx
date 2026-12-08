"use client";

import { DocumentTitle } from "@/components/document-title";
import { LoyaltyPage } from "@/components/loyalty/loyalty-page";

export default function Page() {
  return (
    <>
      <DocumentTitle title="Loyalty sign-up form" />
      <LoyaltyPage tab="form" />
    </>
  );
}
