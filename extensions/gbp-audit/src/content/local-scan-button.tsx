import { useState } from "react";
import { Loader2, Zap } from "lucide-react";

/** Coral "Local scan" button. `run` reports progress text while it works. */
export function LocalScanButton({ run }: { run: (progress: (m: string) => void) => Promise<void> }) {
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <button
      type="button"
      title="Compare every profile in these results"
      disabled={!!msg}
      onClick={async () => {
        setMsg("Starting");
        try {
          await run(setMsg);
        } finally {
          setMsg(null);
        }
      }}
      className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control bg-coral px-3 text-[13px] font-semibold text-ink shadow-tab hover:brightness-95 disabled:opacity-80"
    >
      {msg ? <Loader2 className="size-3.5 animate-spin" /> : <Zap className="size-3.5 fill-current" />}
      {msg ?? "Local scan"}
    </button>
  );
}
