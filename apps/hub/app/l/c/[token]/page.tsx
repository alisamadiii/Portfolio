import type { Metadata } from "next";

import { MemberCardPage } from "@/components/loyalty/public/member-card-page";

// One customer's loyalty card: stamps, the code staff scan, and the Apple /
// Google Wallet buttons. The signed token in the link is the permission.
export const metadata: Metadata = {
  title: { absolute: "Your rewards card" },
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <MemberCardPage token={token} />;
}
