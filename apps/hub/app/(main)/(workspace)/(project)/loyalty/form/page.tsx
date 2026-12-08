import { redirect } from "next/navigation";

// Old Loyalty tab (before the 2026-12-08 redesign).
export default function Page() {
  redirect("/loyalty/design");
}
