import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/** Eyebrow on the Uber Eats / DoorDash / Grubhub pages: they live under Orders. */
export function BackToOrders() {
  return (
    <Link href="/orders" className="inline-flex items-center gap-1 text-dim hover:text-ink">
      <ChevronLeft className="size-3.5" />
      Orders
    </Link>
  );
}
