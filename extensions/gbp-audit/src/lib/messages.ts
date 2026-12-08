// Content script ↔ service worker messages.

/** Work a content script does in a tab we opened (Google rewrites URLs, so jobs ride on the tab id). */
export type Job =
  | { kind: "reviews"; auditId: string; expected: number }
  | { kind: "posts"; auditId: string }
  | { kind: "rank"; auditId: string; checkIndex: number; featureId: string | null; name: string };

export type Message =
  | { type: "open-report"; path: string; active?: boolean }
  | { type: "open-url"; url: string; active?: boolean }
  | { type: "open-job"; url: string; job: Job; active?: boolean }
  | { type: "get-job" }
  | { type: "job-done"; openReport?: string }
  | { type: "fetch-text"; url: string };

export type FetchTextResult = { ok: boolean; status: number; url: string; text: string; error?: string };

export function send<T = unknown>(msg: Message): Promise<T> {
  return chrome.runtime.sendMessage(msg) as Promise<T>;
}

/** Opens a report page (hash route) of the extension in a new tab. */
export function openReport(path: string) {
  return send({ type: "open-report", path });
}
