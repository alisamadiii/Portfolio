import { redirect } from "next/navigation";

// SEO became Local Rank (2026-11-30); the guide opens from that page.
export default function ProjectSeoPage() {
  redirect("/local-rank");
}
