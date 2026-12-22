import { DocumentTitle } from "@/components/document-title";
import { HostingOverview } from "@/components/hosting/hosting-overview";

export default function Page() {
  return (
    <>
      <DocumentTitle title="Hosting" />
      <HostingOverview />
    </>
  );
}
