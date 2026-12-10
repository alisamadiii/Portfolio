import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import { capCacheBlocks } from "../prompt";
import type { ChatProvider, ContentBlock, ProviderEvent, ProviderMessage, ProviderRequest } from "../types";

// Production provider: Anthropic Messages API with streaming, prompt caching
// on the system blocks and a server-side tool loop (max req.maxToolCalls).

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic());

export const isAnthropicConfigured = () => !!process.env.ANTHROPIC_API_KEY;

const toApiMessages = (messages: ProviderMessage[]): Anthropic.MessageParam[] =>
  messages.map((m) => ({
    role: m.role,
    content:
      typeof m.content === "string"
        ? m.content
        : m.content.map((b): Anthropic.ContentBlockParam => {
            if (b.type === "text") return { type: "text", text: b.text };
            if (b.type === "tool_use") return { type: "tool_use", id: b.id, name: b.name, input: (b.input ?? {}) as Record<string, unknown> };
            return { type: "tool_result", tool_use_id: b.tool_use_id, content: b.content, is_error: b.is_error };
          }),
  }));

export const anthropicProvider: ChatProvider = {
  name: "anthropic",
  async *stream(req: ProviderRequest): AsyncIterable<ProviderEvent> {
    // Never more than 4 cache_control blocks, whatever the engine sends.
    const system: Anthropic.TextBlockParam[] = capCacheBlocks(req.system).map((b) => ({
      type: "text",
      text: b.text,
      ...(b.cache ? { cache_control: { type: "ephemeral" as const } } : {}),
    }));
    const tools: Anthropic.Tool[] = req.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.input_schema as Anthropic.Tool.InputSchema,
    }));
    const messages = toApiMessages(req.messages);
    let toolCalls = 0;

    for (let round = 0; round < req.maxToolCalls + 1; round++) {
      const stream = anthropic().messages.stream(
        {
          model: req.model,
          max_tokens: req.maxTokens,
          system,
          messages,
          ...(tools.length && toolCalls < req.maxToolCalls ? { tools } : {}),
        },
        { signal: req.signal }
      );
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield { type: "text_delta", text: event.delta.text };
        }
      }
      const final = await stream.finalMessage();
      yield {
        type: "usage",
        model: final.model,
        inputTokens: final.usage.input_tokens,
        outputTokens: final.usage.output_tokens,
        cacheRead: final.usage.cache_read_input_tokens ?? undefined,
        cacheWrite: final.usage.cache_creation_input_tokens ?? undefined,
      };
      const uses = final.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      if (final.stop_reason !== "tool_use" || !uses.length) {
        yield { type: "done", stopReason: final.stop_reason ?? "end_turn" };
        return;
      }
      const assistantBlocks: ContentBlock[] = final.content.flatMap((b): ContentBlock[] =>
        b.type === "text" ? [{ type: "text", text: b.text }] : b.type === "tool_use" ? [{ type: "tool_use", id: b.id, name: b.name, input: b.input }] : []
      );
      messages.push({ role: "assistant", content: toApiMessages([{ role: "assistant", content: assistantBlocks }])[0]!.content });
      const results: ContentBlock[] = [];
      for (const use of uses) {
        toolCalls++;
        yield { type: "tool_call", id: use.id, name: use.name, input: use.input };
        const r = await req.runTool(use.name, use.input);
        yield { type: "tool_result", id: use.id, name: use.name, result: r.result, isError: r.isError };
        results.push({ type: "tool_result", tool_use_id: use.id, content: JSON.stringify(r.result).slice(0, 20_000), is_error: r.isError });
      }
      messages.push({ role: "user", content: toApiMessages([{ role: "user", content: results }])[0]!.content });
      if (toolCalls >= req.maxToolCalls) {
        // One last text-only round so the visitor gets a reply.
        continue;
      }
    }
    yield { type: "done", stopReason: "max_tool_calls" };
  },
};
