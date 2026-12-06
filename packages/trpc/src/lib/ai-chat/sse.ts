import type { ChatStreamEvent } from "./types";

// Server-sent events framing shared by the widget routes. Pure.

export const encodeSse = (event: ChatStreamEvent, id?: number | string): string =>
  `${id !== undefined ? `id: ${id}\n` : ""}event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

export const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
} as const;

/**
 * A streaming Response. `run` gets `send` (one event) and must resolve when
 * done; a heartbeat comment goes out every 15 s so proxies keep the socket.
 */
export const sseResponse = (
  run: (send: (event: ChatStreamEvent, id?: number | string) => void, signal: AbortSignal) => Promise<void>,
  headers: Record<string, string> = {}
): Response => {
  const encoder = new TextEncoder();
  const ac = new AbortController();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };
      const heartbeat = setInterval(() => write(": ping\n\n"), 15_000);
      const finish = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      run((event, id) => write(encodeSse(event, id)), ac.signal)
        .catch((error) => {
          write(encodeSse({ type: "error", message: error instanceof Error ? error.message : "Something went wrong." }));
        })
        .finally(finish);
    },
    cancel() {
      ac.abort();
    },
  });
  return new Response(stream, { headers: { ...SSE_HEADERS, ...headers } });
};
