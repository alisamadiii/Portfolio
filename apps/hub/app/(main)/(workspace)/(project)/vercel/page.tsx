import { DocumentTitle } from "@/components/document-title";
import { VercelOverview } from "@/components/vercel/vercel-overview";

export default function Page() {
  return (
    <>
      <DocumentTitle title="Vercel" />
      <VercelOverview />
    </>
  );
}
