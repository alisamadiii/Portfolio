"use client";

import { DocumentTitle } from "@/components/document-title";
import { UpdatesPage } from "@/components/client-updates/updates-page";

// Free on every project: notes and questions from us to the client.
export default function ProjectUpdatesPage() {
  return (
    <>
      <DocumentTitle title="Updates" />
      <UpdatesPage />
    </>
  );
}
