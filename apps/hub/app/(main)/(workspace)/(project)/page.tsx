import { Suspense } from "react";

import { ActiveSessionsBanner } from "@/components/active-sessions-banner";
import { DocumentTitle } from "@/components/document-title";
import { CreatedConfetti } from "@/components/project/created-confetti";
import { HomePage } from "@/components/project/home-page";

export default function ProjectHomePage() {
  return (
    <>
      <DocumentTitle title="Dashboard" />
      <Suspense fallback={null}>
        <CreatedConfetti />
      </Suspense>
      <ActiveSessionsBanner />
      <HomePage />
    </>
  );
}
