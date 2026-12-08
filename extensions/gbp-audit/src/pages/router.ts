import { useEffect, useState } from "react";

/** Tiny hash router: "#/basic/<id>?x=1" → { path: ["basic", "<id>"], query }. */
export function useRoute() {
  const read = () => {
    const raw = location.hash.replace(/^#/, "") || "/";
    const [p, q = ""] = raw.split("?");
    return { path: p!.split("/").filter(Boolean), query: new URLSearchParams(q) };
  };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}
