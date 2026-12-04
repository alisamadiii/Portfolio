import { DocumentTitle } from "@/components/document-title";
import { HostingDomains } from "@/components/hosting/hosting-domains";

export default function Page() {
  return (
    <>
      <DocumentTitle title="Domains" />
      <HostingDomains />
    </>
  );
}
