import type { ChatDesign, ChatScriptStep, ChatStepType } from "@workspace/drizzle/schema";

// Pure helpers shared by the engine, the widget API, the hub pages and the
// eval harness. No server imports.

export const MAX_MESSAGE_CHARS = 2000;
export const MAX_SUGGESTIONS = 4;
export const MAX_TOOL_CALLS = 6;
export const HISTORY_TURNS = 20;
/** Knowledge the system prompt may carry (chars; ~4 chars per token). */
export const KNOWLEDGE_CHAR_BUDGET = 96_000;
export const HUMAN_AUTO_RETURN_MS = 30 * 60 * 1000;
export const RETENTION_DAYS = 365;
/** Scope claim of the hub Test-chat token (signScopedToken). */
export const CHAT_SANDBOX_SCOPE = "chat-sandbox";

export const DEFAULT_DESIGN: ChatDesign = {
  accent: "#2563EB",
  theme: "auto",
  position: "right",
  launcherStyle: "round",
  launcherLabel: "Questions? Ask us",
  assistantName: "",
  logoKey: null,
  welcome: "",
  suggestions: ["What are your hours?", "Get a quote"],
  autoOpenAfterSec: null,
  askContactFirst: false,
  sound: true,
  poweredBy: true,
};

export const DESIGN_KEYS = Object.keys(DEFAULT_DESIGN) as (keyof ChatDesign)[];

export const COLOR_PRESETS = ["#2563EB", "#FC8464", "#1F9D55", "#7C3AED", "#1D1D1F", "#D91E4A"] as const;

export const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Strip tags, collapse whitespace, cap length. Visitor text and anything that reaches the model. */
export const sanitizeText = (value: unknown, max = MAX_MESSAGE_CHARS): string =>
  String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);

/** Rough token count (4 chars per token) for budgets and stored sizes. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

/** The assistant's display name: the design's name, else the business name, else a neutral label. */
export const assistantDisplayName = (design: Pick<ChatDesign, "assistantName">, businessName: string | null) =>
  design.assistantName.trim() || businessName?.trim() || "Assistant";

export const defaultWelcome = (businessName: string | null) =>
  businessName
    ? `Hi! I'm the ${businessName} assistant. I can answer questions or get you a quote.`
    : "Hi! I can answer questions or get you a quote.";

/** `data-pages="/services/*,/contact"` style globs against a pathname. */
export const pathMatches = (patterns: string, pathname: string): boolean => {
  const list = patterns
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (!list.length) return false;
  return list.some((p) => {
    const re = new RegExp(
      "^" +
        p
          .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
          .replace(/\*\*/g, "\u0000")
          .replace(/\*/g, "[^/]*")
          .replace(/\u0000/g, ".*") +
        "/?$"
    );
    return re.test(pathname);
  });
};

// ─── Theme (same math as the widget; the hub preview reuses it) ─

const hexRgb = (h: string): [number, number, number] => {
  let v = h.replace("#", "");
  if (v.length === 3) v = v.split("").map((c) => c + c).join("");
  const n = parseInt(v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** WCAG relative luminance of a hex color. */
export const luminance = (hex: string) => {
  const c = hexRgb(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};

/**
 * Text on the accent: whichever of ink / white has the higher WCAG contrast.
 * White wins only below L = 0.205 (deep blues, purples, reds); coral, yellow,
 * greens get ink. White on coral fails AA, which is why the hub never does it.
 */
export const ON_ACCENT_THRESHOLD = 0.205;
export const onAccent = (hex: string) => (luminance(hex) > ON_ACCENT_THRESHOLD ? "#1D1D1F" : "#FFFFFF");

// ─── Skills / scripts ───────────────────────────────────────────

export const STEP_LABELS: Record<ChatStepType, string> = {
  when: "Trigger",
  ask: "Question",
  do: "Action",
  show: "Reply",
  say: "Reply",
};

/** Human-readable playbook for the system prompt: "When X: 1. Ask… 2. Call…". */
export const compilePlaybook = (name: string, steps: ChatScriptStep[]): string => {
  const when = steps.find((s) => s.type === "when");
  const rest = steps.filter((s) => s.type !== "when");
  const lines = rest.map((s, i) => {
    const n = i + 1;
    switch (s.type) {
      case "ask": {
        const req = s.required?.length ? ` (required: ${s.required.join(", ")})` : "";
        const opts = s.optionsFrom ? ` Offer choices from ${s.optionsFrom} with show_choices.` : "";
        return `${n}. Ask: "${s.text}"${req}.${opts}`;
      }
      case "do":
        return `${n}. Call the ${s.tool ?? "tool"} tool${s.text ? ` to ${lc(s.text)}` : ""}${s.note ? ` (${s.note})` : ""}.`;
      case "show":
        return `${n}. Show ${s.part ? `the ${s.part} reply` : lc(s.text)}${s.note ? ` (${s.note})` : ""}.`;
      case "say":
        return `${n}. Say: "${s.text}"`;
      default:
        return `${n}. ${s.text}`;
    }
  });
  return `${name}. When: ${when?.text ?? "the visitor asks for this"}\n${lines.join("\n")}`;
};

const lc = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** Outcome precedence: lead beats needs_reply beats answered. */
export const higherOutcome = (
  current: "answered" | "lead" | "needs_reply" | null,
  next: "answered" | "lead" | "needs_reply"
) => {
  const rank = { answered: 1, needs_reply: 2, lead: 3 } as const;
  if (!current) return next;
  return rank[next] > rank[current] ? next : current;
};

export const E164ish = /^\+?[0-9(][0-9 ().-]{5,}[0-9]$/;
export const normalizePhone = (value: string): string | null => {
  const digits = value.replace(/[^0-9+]/g, "");
  if (!E164ish.test(value.trim()) || digits.replace(/\D/g, "").length < 7) return null;
  return value.trim();
};
export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

/** The phone's last seven digits appear somewhere in the text (knowledge, business info). */
export const phoneInText = (text: string, phone: string) => {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 && text.replace(/\D/g, "").includes(digits.slice(-7));
};
export const emailInText = (text: string, email: string) => text.toLowerCase().includes(email.trim().toLowerCase());

/** Cuts a reply at its last sentence end (". ! ?"), for replies the model could not finish. Unchanged when there is none. */
export const trimToSentence = (text: string): string => {
  const t = text.trim();
  const m = t.match(/^[\s\S]*[.!?]["')\]]?(?=\s|$)/);
  return m ? m[0].trim() : t;
};
export const endsSentence = (text: string) => /[.!?]["')\]]?$/.test(text.trim());

/**
 * Adds a tool's part to a reply. The model sometimes calls the same display
 * tool twice in one turn (two identical show_choices blocks): an identical
 * part is dropped, and a second choices part replaces the first so a reply
 * never shows two rows of answer buttons.
 */
export const mergePart = <P extends { type: string }>(parts: P[], part: P): { parts: P[]; added: boolean } => {
  const key = JSON.stringify(part);
  if (parts.some((p) => JSON.stringify(p) === key)) return { parts, added: false };
  if (part.type === "choices") return { parts: [...parts.filter((p) => p.type !== "choices"), part], added: true };
  return { parts: [...parts, part], added: true };
};

/**
 * A reply arrives in text segments split by tool calls. Keep them all, in
 * order, but drop a segment that only restates one already kept (the model
 * often repeats itself after a tool result), and let a longer restatement
 * replace the shorter one.
 */
const STOPWORDS = new Set(
  "the and for with that this from have has are was were his her its our your you they them their what when where which who will can not but all any also does did into over then than more most just about there here very".split(" ")
);

/** Content words of a segment: lowercase, 3+ chars, no stopwords. */
const contentWords = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
  );

/**
 * A later segment that says the same thing in other words (the model answered,
 * called show_links, then answered again). Short follow-ups are never treated
 * as restatements: "Tap the link for his full story." stays.
 */
export const isRestatement = (earlier: string, later: string): boolean => {
  const a = contentWords(earlier);
  const b = contentWords(later);
  if (b.size < 8 || a.size < 8) return false;
  let shared = 0;
  for (const w of b) if (a.has(w)) shared++;
  return shared / Math.min(a.size, b.size) >= RESTATEMENT_OVERLAP;
};

/** Share of content words two answers have in common before the later one counts as a repeat. */
export const RESTATEMENT_OVERLAP = 0.45;

export const joinSegments = (segments: string[]): string => {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const kept: string[] = [];
  for (const raw of segments) {
    const seg = raw.trim();
    const n = norm(seg);
    if (!n) continue;
    if (kept.some((k) => norm(k).includes(n))) continue;
    // Paraphrased repeat: keep the first, it is what the visitor already read.
    if (kept.some((k) => isRestatement(k, seg))) continue;
    const shorter = kept.findIndex((k) => n.includes(norm(k)));
    if (shorter >= 0) kept[shorter] = seg;
    else kept.push(seg);
  }
  return kept.join(" ");
};

export const formatPrice = (cents: number | null, currency = "USD") => {
  if (cents == null) return "";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(
      cents / 100
    );
  } catch {
    return `$${(cents / 100).toFixed(2)}`;
  }
};

/** The embed snippet clients paste (Install tab). data-key = the project id, same as the forms snippet. */
export const embedSnippet = (apiUrl: string, projectId: string) =>
  `<!-- Ali Samadi Agency · AI chat -->\n<script src="${apiUrl}/chat-widget.js" data-key="${projectId}" async></script>`;

export const DEV_API_SNIPPET = `// Optional: control the chat from your own code
AgencyChat.open();                              // open the chat
AgencyChat.open({ message: "Get a quote" });     // open and send a message
AgencyChat.identify({ name, phone });            // skip the contact step
AgencyChat.on("lead", (lead) => { /* … */ });    // events: open, close, message, lead, book, handoff
// "Book" buttons in the chat click your page's [data-book] element (your own booking
// modal or link). Or handle it yourself:
window.AgencyChatBook = (url) => { /* open your booking modal */ };`;
