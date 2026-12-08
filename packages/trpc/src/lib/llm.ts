import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import { chatProviderName } from "./ai-chat/providers";
import { buildReplyPrompt, type ReplyPromptInput } from "./reviews-ai-shared";

// One-shot text generation on the api (Claude, ANTHROPIC_API_KEY). The chat
// and site editing stay in content-pilot; this is for small server jobs.
// CHAT_AI_PROVIDER=claude-cli (never in prod) runs it through the local
// Claude Code login instead, like the AI chat.

const REVIEW_MODEL = "claude-haiku-5-5";

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic());

export const isLlmConfigured = () => chatProviderName() === "claude-cli" || !!process.env.ANTHROPIC_API_KEY;

/** One prompt through the Claude Agent SDK on this machine's Claude Code login. Local tests only. */
async function viaClaudeCli(system: string, user: string): Promise<string> {
  const [{ query }, { sanitizedEnv }] = await Promise.all([
    import("@anthropic-ai/claude-agent-sdk"),
    import("./ai-chat/providers/claude-cli"),
  ]);
  const run = query({
    prompt: user,
    options: {
      env: sanitizedEnv(),
      model: REVIEW_MODEL,
      systemPrompt: system,
      tools: [],
      permissionMode: "dontAsk",
      maxTurns: 1,
      settingSources: [],
      persistSession: false,
      thinking: { type: "disabled" },
    } as Parameters<typeof query>[0]["options"],
  });
  for await (const m of run as AsyncIterable<Record<string, unknown>>) {
    if (m.type !== "result") continue;
    if (m.is_error || m.subtype !== "success" || typeof m.result !== "string") {
      throw new Error(`Claude CLI: ${String(m.subtype)}`);
    }
    return m.result;
  }
  throw new Error("Claude CLI returned nothing.");
}

/** Draft the owner's reply to one review. Throws when the model declines or returns nothing. */
export async function generateReviewReply(input: ReplyPromptInput): Promise<string> {
  const { system, user } = buildReplyPrompt(input);
  if (chatProviderName() === "claude-cli") return houseStyle(await viaClaudeCli(system, user));
  const response = await anthropic().messages.create({
    model: REVIEW_MODEL,
    max_tokens: 2000,
    output_config: { effort: "low" },
    system,
    messages: [{ role: "user", content: user }],
  });
  if (response.stop_reason === "refusal") throw new Error("The AI declined to write this reply.");
  const text = response.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("")
    .trim();
  return houseStyle(text);
}

function houseStyle(reply: string) {
  const text = reply.trim();
  if (!text) throw new Error("The AI returned an empty reply.");
  // Belt and braces for the house style.
  return text.replace(/\s*—\s*/g, ", ");
}
