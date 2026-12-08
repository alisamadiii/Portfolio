"use client";

import { DocumentTitle } from "@/components/document-title";
import { GooglePage } from "@/components/google/google-page";

export default function Page() {
  return (
    <>
      <DocumentTitle title="Google settings" />
      <GooglePage tab="settings" />
    </>
  );
}
