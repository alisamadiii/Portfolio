import type { Metadata, Viewport } from "next";

import { iosThemeColor } from "@/components/loyalty/public/ios-theme";
import { ScannerPage } from "@/components/loyalty/public/scanner-page";

// The staff scanner: camera reads a customer's card, one tap adds a stamp.
// No login: the signed link is the permission (Loyalty › Share › Reset link).
export const metadata: Metadata = {
  title: { absolute: "Stamp scanner" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, themeColor: iosThemeColor("auto") };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ScannerPage token={token} />;
}
