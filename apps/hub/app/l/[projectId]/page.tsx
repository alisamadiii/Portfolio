import type { Metadata } from "next";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.alisamadii.com").replace(/\/$/, "");

// The hosted loyalty sign-up page (the counter QR). The same loyalty-widget.js
// as on the client's website, full page: sign up → Add to Apple Wallet → Added.
export const metadata: Metadata = {
  title: { absolute: "Rewards card" },
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return (
    <main className="min-h-dvh bg-white sm:bg-canvas sm:py-14">
      <div data-ah-loyalty />
      <script src={`${API_URL}/loyalty-widget.js`} data-key={projectId} data-mode="page" async />
    </main>
  );
}
