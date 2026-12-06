import { notFound } from "next/navigation";

import { SetupSection } from "@/components/inbox/setup-section";
import { SETUP_SECTIONS, type SetupSectionId } from "@/components/inbox/setup-sections";

/** /inbox/setup/knowledge|skills|design|install: the AI chat settings pages. */
export default async function InboxSetupSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!(SETUP_SECTIONS as readonly string[]).includes(section)) notFound();
  return <SetupSection section={section as SetupSectionId} />;
}
