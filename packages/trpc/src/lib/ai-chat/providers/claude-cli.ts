import "server-only";

import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import type { z } from "zod";

import type { ChatProvider, ProviderEvent, ProviderMessage, ProviderRequest } from "../types";

// TEST-ONLY provider: runs a turn through the Claude Agent SDK, which uses
// the Claude Code login on this machine (no API key). Same interface as the
// Anthropic provider so the engine can't tell them apart. Our tools are
// exposed as an in-process MCP server ("chat"), every built-in tool is off.
// Refuses to load in production.

if (process.env.NODE_ENV === "production") {
  throw new Error("The claude-cli chat provider is for local testing only.");
}

const SERVER = "chat";
const LIMIT_RE = /hit your .*limit|usage limit|rate limit.*resets/i;
const PREFIX = `mcp__${SERVER}__`;
const STRIP_ENV = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "CLAUDE_CONFIG_DIR",
  "CLAUDECODE",
  "CLAUDE_PID",
  "CLAUDE_EFFORT",
  "AI_AGENT",
  "NODE_OPTIONS",
];

export const sanitizedEnv = (base: NodeJS.ProcessEnv = process.env): Record<string, string> => {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(base)) {
    if (typeof v !== "string") continue;
    if (STRIP_ENV.includes(k) || k.startsWith("CLAUDE_CODE_")) continue;
    env[k] = v;
  }
  env.CLAUDE_AGENT_SDK_CLIENT_APP = "portfolio-ai-chat-test/0.1";
  return env;
};

/** Prior turns as text: the server owns history, each turn is a fresh query. */
export const renderHistory = (messages: ProviderMessage[]): string => {
  const prior = messages.slice(0, -1);
  const last = messages.at(-1);
  const lines: string[] = [];
  for (const m of prior) {
    if (typeof m.content === "string") {
      lines.push(`${m.role === "user" ? "Visitor" : "Assistant"}: ${m.content}`);
      continue;
    }
    for (const b of m.content) {
      if (b.type === "text") lines.push(`${m.role === "user" ? "Visitor" : "Assistant"}: ${b.text}`);
      else if (b.type === "tool_use") lines.push(`Assistant: [called ${b.name} ${JSON.stringify(b.input)}]`);
      else if (b.type === "tool_result") lines.push(`[tool result: ${b.content.slice(0, 600)}]`);
    }
  }
  const current = !last ? "" : typeof last.content === "string" ? last.content : last.content.map((b) => (b.type === "text" ? b.text : "")).join("\n");
  return [
    lines.length ? `<conversation_history>\n${lines.join("\n")}\n</conversation_history>` : "",
    `<current_message>\n${current}\n</current_message>`,
    "Reply to the current message as the assistant. Call tools when the rules say so.",
  ]
    .filter(Boolean)
    .join("\n\n");
};

let cwd: string | null = null;

export function createClaudeCliProvider(zodShapes: Record<string, z.ZodRawShape>): ChatProvider {
  return {
    name: "claude-cli",
    async *stream(req: ProviderRequest): AsyncIterable<ProviderEvent> {
      const sdk = await import("@anthropic-ai/claude-agent-sdk");
      const { query, createSdkMcpServer, tool } = sdk;
      cwd ??= mkdtempSync(join(tmpdir(), "ai-chat-cli-"));
      const pending = new Map<string, string>();
      const queue: ProviderEvent[] = [];
      const waiters: (() => void)[] = [];
      let finished = false;
      let doneSent = false;
      const push = (e: ProviderEvent) => {
        if (e.type === "done") {
          if (doneSent) return;
          doneSent = true;
        }
        queue.push(e);
        waiters.shift()?.();
      };

      const server = createSdkMcpServer({
        name: SERVER,
        version: "1.0.0",
        tools: req.tools.map((t) =>
          tool(t.name, t.description, zodShapes[t.name] ?? {}, async (args: unknown) => {
            const r = await req.runTool(t.name, args);
            return { content: [{ type: "text" as const, text: JSON.stringify(r.result) }], isError: r.isError };
          })
        ),
      });

      const ac = new AbortController();
      req.signal.addEventListener("abort", () => ac.abort(), { once: true });
      const systemPrompt = req.system.map((b) => b.text).join("\n\n");

      const run = query({
        prompt: renderHistory(req.messages),
        options: {
          cwd,
          env: sanitizedEnv(),
          model: req.model,
          systemPrompt,
          tools: [],
          disallowedTools: ["Bash", "Task", "WebFetch", "WebSearch", "Read", "Edit", "Write", "Glob", "Grep"],
          mcpServers: { [SERVER]: server },
          strictMcpConfig: true,
          allowedTools: req.tools.map((t) => PREFIX + t.name),
          permissionMode: "dontAsk",
          maxTurns: req.maxToolCalls + 2,
          maxBudgetUsd: 1,
          settingSources: [],
          persistSession: false,
          thinking: { type: "disabled" },
          includePartialMessages: true,
          abortController: ac,
          stderr: (s: string) => {
            if (process.env.CHAT_CLI_DEBUG) console.error("[claude-cli]", s.trim());
          },
        } as Parameters<typeof query>[0]["options"],
      });

      let firstModel: string | null = null;
      let sawText = false;
      const consume = (async () => {
        try {
          for await (const m of run as AsyncIterable<Record<string, unknown>>) {
            const type = m.type as string;
            if (type === "stream_event") {
              const ev = m.event as { type: string; delta?: { type: string; text?: string } };
              if (!m.parent_tool_use_id && ev.type === "content_block_delta" && ev.delta?.type === "text_delta" && ev.delta.text) {
                // The CLI reports a subscription usage limit as plain assistant text: never show that to a visitor.
                if (LIMIT_RE.test(ev.delta.text)) {
                  push({ type: "error", message: "Claude Code usage limit reached: " + ev.delta.text.trim() });
                  continue;
                }
                sawText = true;
                push({ type: "text_delta", text: ev.delta.text });
              }
            } else if (type === "assistant") {
              const msg = m.message as { model?: string; content?: { type: string; id?: string; name?: string; input?: unknown; text?: string }[] };
              firstModel ??= msg.model ?? null;
              for (const b of msg.content ?? []) {
                if (b.type === "tool_use" && b.id && b.name) {
                  const name = b.name.startsWith(PREFIX) ? b.name.slice(PREFIX.length) : b.name;
                  pending.set(b.id, name);
                  push({ type: "tool_call", id: b.id, name, input: b.input });
                }
              }
            } else if (type === "user") {
              const msg = m.message as { content?: unknown };
              if (Array.isArray(msg.content)) {
                for (const b of msg.content as { type: string; tool_use_id?: string; content?: unknown; is_error?: boolean }[]) {
                  if (b.type === "tool_result" && b.tool_use_id) {
                    const name = pending.get(b.tool_use_id) ?? "tool";
                    let result: unknown = b.content;
                    const text = Array.isArray(b.content) ? (b.content as { text?: string }[]).map((c) => c.text ?? "").join("") : typeof b.content === "string" ? b.content : "";
                    try {
                      result = text ? JSON.parse(text) : b.content;
                    } catch {
                      result = text;
                    }
                    push({ type: "tool_result", id: b.tool_use_id, name, result, isError: b.is_error });
                  }
                }
              }
            } else if (type === "result") {
              const usage = (m.usage ?? {}) as Record<string, number>;
              push({
                type: "usage",
                model: firstModel ?? req.model,
                inputTokens: usage.input_tokens ?? 0,
                outputTokens: usage.output_tokens ?? 0,
                cacheRead: usage.cache_read_input_tokens,
                cacheWrite: usage.cache_creation_input_tokens,
                costUsd: typeof m.total_cost_usd === "number" ? m.total_cost_usd : undefined,
              });
              const subtype = m.subtype as string;
              if (m.is_error || subtype !== "success") {
                const errors = Array.isArray(m.errors) ? (m.errors as string[]).join("; ") : "";
                push({ type: "error", message: `${subtype}${errors ? `: ${errors}` : ""}` });
              }
              // The SDK returns the final text in `result`; when no deltas streamed, surface it.
              if (typeof m.result === "string" && LIMIT_RE.test(m.result)) {
                push({ type: "error", message: "Claude Code usage limit reached: " + m.result.trim() });
              } else if (!sawText && typeof m.result === "string" && m.result.trim() && subtype === "success") {
                push({ type: "text_delta", text: m.result });
              }
              push({ type: "done", stopReason: (m.stop_reason as string) ?? (subtype === "success" ? "end_turn" : subtype) });
            }
          }
        } catch (error) {
          if (!(error instanceof Error && error.name === "AbortError")) {
            push({ type: "error", message: error instanceof Error ? error.message : String(error) });
          }
          push({ type: "done", stopReason: "error" });
        } finally {
          push({ type: "done", stopReason: "end_turn" });
          finished = true;
          waiters.shift()?.();
        }
      })();

      for (;;) {
        while (queue.length) yield queue.shift()!;
        if (finished) break;
        await new Promise<void>((resolve) => waiters.push(resolve));
      }
      await consume;
    },
  };
}
