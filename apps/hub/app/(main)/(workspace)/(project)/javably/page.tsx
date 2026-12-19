import type { Metadata } from "next";

import { JavablyPage } from "@/components/javably/javably-frame";

export const metadata: Metadata = { title: "Javably" };

export default function Page() {
  return <JavablyPage />;
}
