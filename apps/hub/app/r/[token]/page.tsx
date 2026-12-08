import type { Metadata } from "next";

import { ReplyLinkPage } from "@/components/reply-link/reply-link-page";

// Signed link from the review emails: approve and post the AI reply without
// logging in. Opening it posts nothing; the Post button does.
export const metadata: Metadata = {
  title: "Approve your reply",
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ReplyLinkPage token={token} />;
}
