import type { Metadata } from "next";

import { MemberCardPage } from "@/components/loyalty/public/member-card-page";

// The old card link /l/c/<token> (Wallet passes issued before slugs carry it
// on their back): still opens the card, and the page moves the address bar to
// /<slug>/card/<token> once it knows the business.
export const metadata: Metadata = {
  title: { absolute: "Your rewards card" },
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <MemberCardPage token={token} />;
}
