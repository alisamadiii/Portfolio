import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { LogoTile } from "../components/logo";
import { mount } from "./mount";

type Listener = (msg: string) => void;

/** Fixed banner on a scrape tab: tells you what's happening and not to close it. */
export function showJobBanner(title: string): (msg: string) => void {
  let listener: Listener = () => {};
  let pending = "Starting";
  function Banner() {
    const [msg, setMsg] = useState(pending);
    useEffect(() => {
      listener = setMsg;
    }, []);
    return (
      <div className="flex items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 text-[13px] shadow-tab">
        <LogoTile size={24} />
        <div className="flex flex-col">
          <span className="font-semibold text-ink">{title}</span>
          <span className="flex items-center gap-1.5 text-dim">
            <Loader2 className="size-3 animate-spin" /> {msg}. This tab closes itself.
          </span>
        </div>
      </div>
    );
  }
  mount(document.body, "beforeend", "job-banner", "b", <Banner />, "position:fixed;z-index:2147483647;top:16px;right:16px;");
  return (m) => {
    pending = m;
    listener(m);
  };
}
