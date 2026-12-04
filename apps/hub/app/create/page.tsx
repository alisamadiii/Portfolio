import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CreateWizard } from "@/components/create/create-wizard";
import { getServerProjects, getServerSession } from "@/lib/session-server";

export const metadata: Metadata = { title: "New workspace" };

export default async function CreatePage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string }>;
}) {
  const session = await getServerSession();
  if (!session?.user) redirect("/sign-in?redirect=/create");

  const [{ welcome }, projects] = await Promise.all([searchParams, getServerProjects()]);
  // The sign-up page also signs existing accounts in (Google, magic link):
  // someone who already has a workspace goes Home, not into the wizard.
  if (welcome === "1" && projects.length > 0) redirect("/");
  // First workspace (straight from sign-up, or none yet): also ask their name.
  const firstRun = welcome === "1" || projects.length === 0;

  return <CreateWizard defaultName={session.user.name ?? ""} firstRun={firstRun} />;
}
