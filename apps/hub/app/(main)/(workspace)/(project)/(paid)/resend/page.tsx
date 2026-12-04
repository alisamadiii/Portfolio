"use client";

import { DocumentTitle } from "@/components/document-title";
import { ResendPage } from "@/components/resend/resend-page";

export default function ProjectResendPage() {
  return (
    <>
      <DocumentTitle title="Email" />
      <ResendPage />
    </>
  );
}
