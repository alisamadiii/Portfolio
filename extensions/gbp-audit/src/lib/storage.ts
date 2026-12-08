import type { Place } from "./google/place";

export type AuditKind = "basic" | "review" | "post" | "website" | "ai" | "local-scan" | "rank";

export type AuditRecord<T = unknown> = {
  id: string;
  kind: AuditKind;
  createdAt: number;
  /** Page the audit was started from. */
  sourceUrl: string;
  place: Place | null;
  data: T;
};

const key = (id: string) => `audit:${id}`;

export function newId(): string {
  return crypto.randomUUID();
}

export async function saveAudit<T>(rec: AuditRecord<T>): Promise<void> {
  await chrome.storage.local.set({ [key(rec.id)]: rec });
}

export async function getAudit<T>(id: string): Promise<AuditRecord<T> | null> {
  const r = await chrome.storage.local.get(key(id));
  return (r[key(id)] as AuditRecord<T>) ?? null;
}

export async function updateAudit<T>(id: string, patch: Partial<AuditRecord<T>>): Promise<void> {
  const cur = await getAudit<T>(id);
  if (cur) await saveAudit({ ...cur, ...patch });
}

export async function listAudits(): Promise<AuditRecord[]> {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all)
    .filter(([k]) => k.startsWith("audit:"))
    .map(([, v]) => v as AuditRecord)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteAudit(id: string): Promise<void> {
  await chrome.storage.local.remove(key(id));
}

/** chrome.storage.onChanged for one audit, so a report updates while a scrape runs. */
export function watchAudit<T>(id: string, cb: (rec: AuditRecord<T>) => void): () => void {
  const fn = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "local" && changes[key(id)]?.newValue) cb(changes[key(id)]!.newValue as AuditRecord<T>);
  };
  chrome.storage.onChanged.addListener(fn);
  return () => chrome.storage.onChanged.removeListener(fn);
}
