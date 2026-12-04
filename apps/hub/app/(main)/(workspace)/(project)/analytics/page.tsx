"use client";

import { AnalyticsPage } from "@/components/analytics/analytics-page";
import { DocumentTitle } from "@/components/document-title";
import { ProjectFeatureGate } from "@/components/settings/project-paywall";

export default function ProjectAnalyticsPage() {
  return (
    <>
      <DocumentTitle title="Analytics" />
      {/* The layout is edge to edge and one viewport tall here: the paywall and
          the spinner scroll in this box, the page itself scrolls inside. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-auto">
        <ProjectFeatureGate feature="analytics">
          <AnalyticsPage />
        </ProjectFeatureGate>
      </div>
    </>
  );
}
