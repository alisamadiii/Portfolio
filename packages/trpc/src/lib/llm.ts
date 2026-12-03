import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import { buildReplyPrompt, type ReplyPromptInput } from "./reviews-ai-shared";

// One-shot text generation on the api (Claude, ANTHROPIC_API_KEY). The chat
// and site editing stay in content-pilot; this is for small server jobs.

const REVIEW_MODEL = "claude-haiku-5-5";

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic());

export const isLlmConfigured = () => !!process.env.ANTHROPIC_API_KEY;

/** Draft the owner's reply to one review. Throws when the model declines or returns nothing. */
export async function generateReviewReply(input: ReplyPromptInput): Promise<string> {
  const { system, user } = buildReplyPrompt(input);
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
  if (!text) throw new Error("The AI returned an empty reply.");
  // Belt and braces for the house style.
  return text.replace(/\s*—\s*/g, ", ");
}
