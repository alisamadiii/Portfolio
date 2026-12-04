"use client";

import { AnalyticsPage } from "@/components/analytics/analytics-page";
import { DocumentTitle } from "@/components/document-title";

export default function ProjectAnalyticsPage() {
  return (
    <>
      <DocumentTitle title="Analytics" />
      {/* The layout is edge to edge and one viewport tall here: the page
          scrolls inside this box. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-auto">
        <AnalyticsPage />
      </div>
    </>
  );
}
