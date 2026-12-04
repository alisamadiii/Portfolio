import { PlanGate } from "@/components/settings/plan-gate";

// Every page here needs a monthly plan. Free projects still open them and see
// what the page does plus a "Go to billing" button (PlanGate).
export default function PaidLayout({ children }: { children: React.ReactNode }) {
  return <PlanGate>{children}</PlanGate>;
}
