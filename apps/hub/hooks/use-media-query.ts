"use client";

import { useEffect, useState } from "react";

/** True while `query` matches. False on the server and until mounted. */
export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

/** Phones and tablets: below Tailwind's `lg` (1024px). The editor stacks here. */
export const COMPACT_EDITOR_QUERY = "(max-width: 1023px)";
