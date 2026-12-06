"use client";

import { DocumentTitle } from "@/components/document-title";
import { InsightsTab } from "@/components/inbox/insights-tab";

export default function InboxInsightsPage() {
  return (
    <>
      <DocumentTitle title="Insights · Inbox" />
      <InsightsTab />
    </>
  );
}
