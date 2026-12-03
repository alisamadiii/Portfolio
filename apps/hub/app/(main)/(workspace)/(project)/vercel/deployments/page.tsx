import { DocumentTitle } from "@/components/document-title";
import { VercelDeployments } from "@/components/vercel/vercel-deployments";

export default function Page() {
  return (
    <>
      <DocumentTitle title="Deployments" />
      <VercelDeployments />
    </>
  );
}
