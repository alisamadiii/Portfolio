// ─── Pure domain helpers (client-safe) ───────────────────────────

// Public suffixes with two labels, so "shop.co.uk" counts as an apex domain.
const MULTI_PART_SUFFIXES = new Set([
  "co.uk", "org.uk", "me.uk", "ac.uk", "gov.uk", "ltd.uk", "plc.uk",
  "com.au", "net.au", "org.au", "co.nz", "org.nz", "co.za", "com.br",
  "com.mx", "co.jp", "co.in", "co.il", "com.tr", "com.sg", "com.hk",
]);

const HOSTNAME = /^(?=.{1,253}$)(?!-)([a-z0-9-]{1,63}(?<!-)\.)+[a-z]{2,63}$/;

/** "https://WWW.Example.com/path" → "www.example.com"; null when invalid. */
export function normalizeDomain(input: string): string | null {
  const host = input
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
  return HOSTNAME.test(host) ? host : null;
}

const apexLabelCount = (labels: string[]) =>
  MULTI_PART_SUFFIXES.has(labels.slice(-2).join(".")) ? 3 : 2;

/** True for "example.com" / "example.co.uk", false for "www.example.com". */
export function isApexDomain(domain: string): boolean {
  const labels = domain.split(".");
  return labels.length === apexLabelCount(labels);
}

/** "www.shop.example.com" → "www.shop"; "" for an apex domain. */
export function subdomainOf(domain: string): string {
  const labels = domain.split(".");
  return labels.slice(0, Math.max(0, labels.length - apexLabelCount(labels))).join(".");
}
