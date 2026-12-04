import { redirect } from "next/navigation";

export default function OnboardingPage() {
  redirect("/create?welcome=1");
}
