import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { createHttpCaller } from "@workspace/trpc/http-caller";
import { isValidMcpReturnTo } from "@workspace/trpc/lib/cms/mcp-shared";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@workspace/ui/components/empty";

import { McpConsent } from "@/components/mcp-consent";
import { getServerSession } from "@/lib/session-server";

export const metadata: Metadata = {
  title: "Connect",
  robots: { index: false, follow: false },
};

/**
 * Consent page for content-pilot's MCP connector (Claude.ai / ChatGPT / Gemini).
 * Pilot's OAuth server bounces the browser here with the address to return
 * to and an opaque state; after sign-in and consent the api mints a signed
 * grant (`mcp.approve`) and the browser carries it back to pilot. The return
 * address is only ever pilot's own callback — an invalid one gets a message,
 * never a redirect.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ return_to?: string; state?: string; client_name?: string }>;
}) {
  const [{ return_to, state, client_name }, requestHeaders, session] = await Promise.all([
    searchParams,
    headers(),
    getServerSession(),
  ]);

  if (!session?.user) {
    const returnTo = requestHeaders.get("x-return-to");
    redirect(returnTo ? `/sign-in?redirect=${encodeURIComponent(returnTo)}` : "/sign-in");
  }

  const trimmedState = state?.trim() ?? "";
  const valid =
    Boolean(trimmedState) &&
    trimmedState.length <= 200 &&
    isValidMcpReturnTo(return_to, process.env.NEXT_PUBLIC_CONTENT_PILOT_URL);
  if (!valid || !return_to) {
    return (
      <Empty className="absolute inset-0 rounded-none border-0">
        <EmptyHeader>
          <EmptyTitle>Connection request unavailable</EmptyTitle>
          <EmptyDescription>
            This connection request is invalid or has expired. Start again from your AI app.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const list = await createHttpCaller(requestHeaders)
    .mcp.projects.query()
    .catch(() => null);

  const cancelUrl = new URL(return_to);
  cancelUrl.searchParams.set("state", trimmedState);
  cancelUrl.searchParams.set("error", "access_denied");

  return (
    <McpConsent
      clientName={(client_name?.trim() || "An AI app").slice(0, 80)}
      returnTo={return_to}
      state={trimmedState}
      cancelUrl={cancelUrl.toString()}
      projects={list?.projects ?? null}
      excluded={list?.excluded ?? []}
      userEmail={session.user.email}
    />
  );
}
