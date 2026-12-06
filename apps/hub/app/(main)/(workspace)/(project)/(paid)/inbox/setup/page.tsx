"use client";

import { DocumentTitle } from "@/components/document-title";
import { SetupTab } from "@/components/inbox/setup-tab";

export default function InboxSetupPage() {
  return (
    <>
      <DocumentTitle title="Setup · Inbox" />
      <SetupTab />
    </>
  );
}
