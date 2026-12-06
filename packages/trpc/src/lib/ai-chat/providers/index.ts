import "server-only";

import { toolZodShapes } from "../tools";
import type { ChatProvider } from "../types";

// CHAT_AI_PROVIDER picks the model backend: "anthropic" (default, API key) or
// "claude-cli" (local tests through the Claude Code login, never in prod).

let cached: ChatProvider | null = null;

export const chatProviderName = (): "anthropic" | "claude-cli" =>
  process.env.CHAT_AI_PROVIDER === "claude-cli" && process.env.NODE_ENV !== "production" ? "claude-cli" : "anthropic";

export async function getChatProvider(): Promise<ChatProvider> {
  if (cached) return cached;
  if (chatProviderName() === "claude-cli") {
    const mod = await import("./claude-cli");
    cached = mod.createClaudeCliProvider(toolZodShapes());
  } else {
    const mod = await import("./anthropic");
    cached = mod.anthropicProvider;
  }
  return cached;
}

/** Whether the chat can answer at all (key present, or the test provider). */
export const isChatAiReady = () =>
  chatProviderName() === "claude-cli" || !!process.env.ANTHROPIC_API_KEY;
