import { DocumentTitle } from "@/components/document-title";
import { VercelDomains } from "@/components/vercel/vercel-domains";

export default function Page() {
  return (
    <>
      <DocumentTitle title="Domains" />
      <VercelDomains />
    </>
  );
}
