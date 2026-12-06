"use client";

import { DocumentTitle } from "@/components/document-title";
import { ContactsTab } from "@/components/inbox/contacts-tab";

export default function InboxContactsPage() {
  return (
    <>
      <DocumentTitle title="Contacts · Inbox" />
      <ContactsTab />
    </>
  );
}
