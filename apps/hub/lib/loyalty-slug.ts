import { cache } from "react";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.alisamadii.com").replace(/\/$/, "");

// The public rewards pages live at /<project slug>. The hub has no database:
// the api says which project a slug is (GET /api/loyalty/site/<key>), and
// gives the title, description and image for the link preview.

export type LoyaltySite = {
  projectId: string;
  /** Always the project's current slug, also when asked by an old slug or by id. */
  slug: string;
  title: string;
  description: string;
  businessName: string;
  url: string;
  imageUrl: string;
  /** The form's look: light, dark, or auto (follows the device). */
  theme: "light" | "dark" | "auto";
};

/** Slugs are lowercase letters, digits and dashes; anything else is not ours (no request made). */
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** `key`: a slug, a slug from before a rename, or a project id. Null = no such business. */
export const loyaltySite = cache(async (key: string): Promise<LoyaltySite | null> => {
  const value = key.toLowerCase();
  if (!SLUG.test(value)) return null;
  const res = await fetch(`${API_URL}/api/loyalty/site/${value}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`loyalty site lookup failed: ${res.status}`);
  return (await res.json()) as LoyaltySite;
});

/** "?a=1&b=2" from a page's searchParams (kept across the redirects, e.g. the owner app's ?s=). */
export const queryString = (params: Record<string, string | string[] | undefined>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) for (const one of [v].flat()) if (one != null) q.append(k, one);
  const s = q.toString();
  return s ? `?${s}` : "";
};
