import { PlanGate } from "@/components/settings/plan-gate";

// Speed needs a monthly plan (it moved out of the (paid) group into Settings).
export default function SpeedLayout({ children }: { children: React.ReactNode }) {
  return <PlanGate>{children}</PlanGate>;
}
