import { describe, expect, it } from "vitest";
import { z } from "zod";

import type { ProviderEvent } from "../types";
import { renderHistory, sanitizedEnv } from "./claude-cli";

// The pure parts always run. The live smoke test runs only with
// CHAT_AI_PROVIDER=claude-cli (Claude Code login on this machine, no API key).

describe("claude-cli env", () => {
  it("strips every key that would bypass the subscription login or nest a session", () => {
    const env = sanitizedEnv({
      PATH: "/bin",
      ANTHROPIC_API_KEY: "sk",
      CLAUDE_CODE_OAUTH_TOKEN: "t",
      CLAUDECODE: "1",
      CLAUDE_CODE_SESSION_ID: "s",
      CLAUDE_CONFIG_DIR: "/x",
      NODE_OPTIONS: "--inspect",
      HOME: "/Users/x",
    });
    expect(env.PATH).toBe("/bin");
    expect(env.HOME).toBe("/Users/x");
    for (const k of ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDECODE", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CONFIG_DIR", "NODE_OPTIONS"]) {
      expect(env[k]).toBeUndefined();
    }
    expect(env.CLAUDE_AGENT_SDK_CLIENT_APP).toBeDefined();
  });
});

describe("renderHistory", () => {
  it("serialises prior turns and isolates the current message", () => {
    const text = renderHistory([
      { role: "user", content: "hi" },
      { role: "assistant", content: "hello" },
      { role: "user", content: "hours?" },
    ]);
    expect(text).toContain("<conversation_history>\nVisitor: hi\nAssistant: hello\n</conversation_history>");
    expect(text).toContain("<current_message>\nhours?\n</current_message>");
  });
  it("works with a single message", () => {
    expect(renderHistory([{ role: "user", content: "yo" }])).not.toContain("<conversation_history>");
  });
});

const live = process.env.CHAT_AI_PROVIDER === "claude-cli";

describe.skipIf(!live)("claude-cli provider (live, subscription login)", () => {
  it("streams text, calls show_choices through MCP and reports usage", async () => {
    const { createClaudeCliProvider } = await import("./claude-cli");
    const shape = z.object({ options: z.array(z.string()).min(1).max(4) }).shape;
    const provider = createClaudeCliProvider({ show_choices: shape });
    const calls: { name: string; input: unknown }[] = [];
    const events: ProviderEvent[] = [];
    for await (const ev of provider.stream({
      model: "claude-haiku-5-5",
      system: [{ text: "You are a test bot. When asked for options you MUST call the show_choices tool with exactly the options given, then reply with the single word done.", cache: true }],
      messages: [{ role: "user", content: "Offer me the options Red, Green, Blue." }],
      tools: [{ name: "show_choices", description: "Show tappable options", input_schema: z.toJSONSchema(z.object({ options: z.array(z.string()) })) as Record<string, unknown> }],
      maxTokens: 300,
      maxToolCalls: 6,
      signal: AbortSignal.timeout(120_000),
      runTool: async (name, input) => {
        calls.push({ name, input });
        return { result: { shown: (input as { options: string[] }).options } };
      },
    })) {
      events.push(ev);
    }
    expect(calls).toHaveLength(1);
    expect(calls[0]!.name).toBe("show_choices");
    expect((calls[0]!.input as { options: string[] }).options).toEqual(["Red", "Green", "Blue"]);
    expect(events.find((e) => e.type === "tool_call")).toMatchObject({ name: "show_choices" });
    expect(events.some((e) => e.type === "tool_result")).toBe(true);
    expect(events.some((e) => e.type === "text_delta")).toBe(true);
    const usage = events.find((e) => e.type === "usage");
    expect(usage && usage.type === "usage" && usage.outputTokens > 0).toBe(true);
    expect(events.at(-1)?.type).toBe("done");
    expect(events.some((e) => e.type === "error")).toBe(false);
  }, 150_000);
});
