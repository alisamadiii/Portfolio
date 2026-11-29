// Every form on the site sends through here to the api's /api/agency/send, which emails it to Ali
// (a@alisamadii.com) through useSend, with the visitor as reply-to. Same relay the old agency site used.
//   form    short name shown as the email's heading/subject, e.g. "Contact", "Handyman quote"
//   fields  flat key/value pairs (≤ 40); keys become labels ("bestTime" -> "Best time"), blanks are dropped
//   hp      honeypot value (hidden input people never see); bots get a fake success from the api
// Partner links (?ref=CODE) are verified once and remembered for 30 days; every send carries the code.
import { site } from "../data/site";

const API = import.meta.env.PUBLIC_FORMS_API ?? (import.meta.env.DEV ? "http://localhost:3000" : "https://api.alisamadii.com");
const FALLBACK = `Something went wrong. Please try again or email ${site.email}.`;

const REF_KEY = "partner_ref";
const REF_DAYS = 30;
type SavedRef = { code: string; name: string; expires: number };

const savedRef = (): SavedRef | null => {
  try {
    const saved = JSON.parse(localStorage.getItem(REF_KEY) || "null") as SavedRef | null;
    if (saved?.code && saved.expires > Date.now()) return saved;
    localStorage.removeItem(REF_KEY);
  } catch {}
  return null;
};

export async function sendForm(form: string, fields: Record<string, string>, hp = ""): Promise<void> {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) if (typeof v === "string" && v.trim()) clean[k] = v.trim();
  const ref = savedRef();
  if (ref && !clean.referralCode) clean.referralCode = ref.code;

  let res: Response;
  try {
    res = await fetch(`${API}/api/agency/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ form, fields: clean, pageUrl: location.href, hp }),
    });
  } catch {
    throw new Error(FALLBACK);
  }
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new Error(body?.error || FALLBACK);
}

/** Reads ?ref=CODE once, removes it from the address bar, and remembers it if the api says it's a real partner. */
export function initPartnerRef() {
  const params = new URLSearchParams(location.search);
  // Codes are case-insensitive: the api matches them lowercased.
  const code = params.get("ref")?.trim().toLowerCase().slice(0, 60);
  if (!code) return;
  params.delete("ref");
  const query = params.toString();
  history.replaceState(history.state, "", location.pathname + (query ? `?${query}` : "") + location.hash);
  fetch(`${API}/api/partners/ref`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include", // the api also sets its 30-day partner cookie for Client Hub sign-ups
    body: JSON.stringify({ code }),
  })
    .then((res) => res.json())
    .then((body: { valid?: boolean; code?: string; partnerName?: string }) => {
      if (!body?.valid || !body.code) return; // unknown code: change nothing
      try {
        localStorage.setItem(REF_KEY, JSON.stringify({ code: body.code, name: body.partnerName || "", expires: Date.now() + REF_DAYS * 864e5 }));
      } catch {}
    })
    .catch(() => {});
}
