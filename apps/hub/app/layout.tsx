import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";

import { TRPCReactProvider } from "@workspace/trpc/client";
import { HubToaster } from "@/components/theme/hub-theme";
import { cn } from "@workspace/ui/lib/utils";

import { getBaseUrl } from "@/lib/base-url";

import { Providers } from "@/components/providers";

import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});
const appUrl = getBaseUrl();
const description = "Your website, leads, analytics and loyalty cards in one place.";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    template: "%s | Client Hub",
    default: "Client Hub",
  },
  description,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: appUrl,
    siteName: "Client Hub",
    title: "Client Hub",
    description,
    // Image: app/opengraph-image.tsx (one card for every page).
  },
  twitter: {
    card: "summary_large_image",
    title: "Client Hub",
    description,
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={cn(
          "bg-background min-h-screen font-sans antialiased",
          inter.variable,
          jetbrainsMono.variable
        )}
      >
        <TRPCReactProvider>
          <Providers>{children}</Providers>
        </TRPCReactProvider>
        <HubToaster />
      </body>
    </html>
  );
}
