import { DocumentTitle } from "@/components/document-title";
import { HostingDeployments } from "@/components/hosting/hosting-deployments";

export default function Page() {
  return (
    <>
      <DocumentTitle title="Deployments" />
      <HostingDeployments />
    </>
  );
}
