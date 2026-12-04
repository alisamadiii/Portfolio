"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import confetti from "canvas-confetti";

// Brand colors come from the DS tokens, not hex in the component.
const TOKENS = ["--color-coral", "--color-coral-soft", "--color-ink", "--color-coral-text"];

/** One burst from the center of the page after /create lands on Home (?created=1). */
export function CreatedConfetti() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const created = params.get("created") === "1";

  useEffect(() => {
    if (!created) return;
    router.replace(pathname, { scroll: false });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const style = getComputedStyle(document.documentElement);
    const colors = TOKENS.map((t) => style.getPropertyValue(t).trim()).filter(Boolean);
    const fire = (ratio: number, opts: confetti.Options) =>
      confetti({
        origin: { x: 0.5, y: 0.5 },
        particleCount: Math.round(180 * ratio),
        colors,
        disableForReducedMotion: true,
        zIndex: 60,
        ...opts,
      });
    // Layered burst: a tight fast core plus a wide slow spray.
    fire(0.25, { spread: 26, startVelocity: 55 });
    fire(0.2, { spread: 60 });
    fire(0.35, { spread: 100, decay: 0.91, scalar: 0.8 });
    fire(0.1, { spread: 120, startVelocity: 25, decay: 0.92, scalar: 1.2 });
    fire(0.1, { spread: 120, startVelocity: 45 });
  }, [created, pathname, router]);

  return null;
}
