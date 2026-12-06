"use client";

import { useEffect, useState } from "react";

/**
 * Height of the visible viewport in px, tracking the on-screen keyboard
 * through `window.visualViewport`. Undefined while `enabled` is false or
 * the browser has no visualViewport, so callers fall back to CSS heights.
 * Only the phone editor uses it: `100dvh` ignores the keyboard, which left
 * the chat composer hidden behind it.
 */
export function useVisualViewportHeight(enabled: boolean) {
  const [height, setHeight] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (!enabled) {
      setHeight(undefined);
      return;
    }
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      setHeight(Math.round(vv.height));
      // iOS pans the page up when the keyboard opens; keep it pinned.
      if (window.scrollY !== 0) window.scrollTo(0, 0);
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [enabled]);
  return height;
}
