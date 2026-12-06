"use client";

import { DocumentTitle } from "@/components/document-title";
import { InboxTab } from "@/components/inbox/inbox-tab";

export default function InboxPage() {
  return (
    <>
      <DocumentTitle title="Inbox" />
      {/* Edge to edge, one viewport tall: the three panes scroll on their own. */}
      <InboxTab />
    </>
  );
}
