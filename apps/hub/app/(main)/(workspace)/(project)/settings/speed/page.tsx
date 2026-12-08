"use client";

import { AgencySpeedPage } from "@/components/agency/settings/speed-page";
import { DocumentTitle } from "@/components/document-title";

export default function SpeedPage() {
  return (
    <>
      <DocumentTitle title="Speed" />
      <AgencySpeedPage />
    </>
  );
}
