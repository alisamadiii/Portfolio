import { cn } from "@workspace/ui/lib/utils";

/**
 * Brand marks of the AI apps the MCP connector supports. Inline SVG so the
 * consent page and the MCP Servers page need no extra requests.
 */

/** Claude's official connector mark (Anthropic's "connected" icon). */
export function ClaudeMark({ className }: { className?: string }) {
  const id = "ai-mark-claude-fill";
  return (
    <svg
      viewBox="0 0 72 72"
      className={cn("size-11", className)}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Claude"
    >
      <rect width="72" height="72" rx="18" fill={`url(#${id})`} />
      <path
        d="M20.1993 44.6036L30.4423 38.8598L30.6111 38.3567L30.4423 38.0766H29.9358L28.2192 37.9722L22.3661 37.8155L17.3008 37.6066L12.3763 37.3456L11.1381 37.0845L9.98438 35.5441L10.0969 34.787L11.1381 34.0821L12.6296 34.2126L15.922 34.4476L20.8746 34.787L24.4484 34.9958L29.7669 35.5441H30.6111L30.7237 35.2047L30.4423 34.9958L30.2172 34.787L25.0957 31.3146L19.552 27.6595L16.6536 25.5447L15.1059 24.4743L14.318 23.4822L13.9803 21.2891L15.3873 19.7227L17.3008 19.8532L17.7792 19.9837L19.7209 21.4719L23.8575 24.6832L29.2604 28.6516L30.0483 29.3043L30.3656 29.0902L30.4142 28.9388L30.0483 28.3383L27.1218 23.0384L23.9982 17.634L22.5912 15.3887L22.2254 14.0572C22.0837 13.4984 22.0002 13.0362 22.0002 12.4646L23.6042 10.2716L24.5047 9.98438L26.6715 10.2716L27.572 11.0548L28.9227 14.1355L31.0895 18.9655L34.4664 25.5447L35.4513 27.5028L35.9859 29.3043L36.1829 29.8526H36.5206V29.5393L36.802 25.8319L37.3085 21.2891L37.815 15.4409L37.9839 13.7961L38.7999 11.8119L40.4321 10.7415L41.6984 11.342L42.7396 12.8301L42.5989 13.7961L41.9798 17.8168L40.7698 24.1088L39.9818 28.3383H40.4321L40.9667 27.79L43.1054 24.9704L46.6792 20.4798L48.255 18.7044L50.1123 16.7463L51.2942 15.8065H53.5454L55.1775 18.2606L54.4459 20.7931L52.1384 23.7172L50.2249 26.1974L47.4812 29.8734L45.7787 32.8289L45.9314 33.0727L46.3415 33.0377L52.5324 31.7062L55.881 31.1058L59.877 30.4269L61.6779 31.2624L61.8749 32.124L61.1714 33.8732L56.8941 34.9175L51.8851 35.9357L44.4262 37.6916L44.3436 37.7581L44.4411 37.9027L47.8048 38.2071L49.24 38.2855H52.7575L59.3141 38.7815L61.0307 39.9042L62.0437 41.2879L61.8749 42.3583L59.2297 43.6898L55.6841 42.8544L47.3827 40.8701L44.5405 40.1652H44.1466V40.4002L46.5104 42.7238L50.8721 46.64L56.3031 51.705L56.5845 52.9582L55.881 53.9503L55.1494 53.8458L50.3656 50.2429L48.5083 48.6242L44.3436 45.0996H44.0622V45.4652L45.0189 46.875L50.1123 54.5246L50.3656 56.8744L49.9997 57.6315L48.6772 58.1014L47.242 57.8404L44.231 53.637L41.1637 48.9375L38.6874 44.708L38.3883 44.8969L36.9145 60.6339L36.2392 61.4433L34.6633 62.0437L33.3407 61.0516L32.6372 59.4329L33.3407 56.2217L34.1849 52.0444L34.8603 48.7287L35.4794 44.6036L35.8575 43.2255L35.8241 43.1334L35.522 43.1841L32.4121 47.4494L27.6846 53.8458L23.9419 57.8404L23.0414 58.2059L21.4937 57.3965L21.6344 55.9606L22.5068 54.6813L27.6846 48.1021L30.8081 44.0031L32.8213 41.6502L32.8017 41.3099L32.6905 41.3004L18.933 50.269L16.4848 50.5823L15.4154 49.5902L15.5561 47.9715L16.0627 47.4494L20.1993 44.6036Z"
        fill="#FAF9F5"
      />
      <defs>
        <linearGradient
          id={id}
          x1="36"
          y1="0"
          x2="36"
          y2="72"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#D97757" />
          <stop offset="1" stopColor="#DB6843" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** OpenAI's knot mark on a black tile. */
export function ChatGptMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex size-11 items-center justify-center rounded-xl bg-black text-white",
        className
      )}
      role="img"
      aria-label="ChatGPT"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-[55%] fill-current"
        aria-hidden="true"
      >
        <path d="M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6 6 0 0 0 4.98 4.18a5.98 5.98 0 0 0-4 2.9 6.05 6.05 0 0 0 .74 7.1 5.98 5.98 0 0 0 .51 4.91 6.05 6.05 0 0 0 6.52 2.9A5.98 5.98 0 0 0 13.26 24a6.06 6.06 0 0 0 5.77-4.21 5.99 5.99 0 0 0 4-2.9 6.06 6.06 0 0 0-.75-7.07Zm-9.02 12.61a4.48 4.48 0 0 1-2.88-1.04l.14-.08 4.78-2.76a.8.8 0 0 0 .39-.68v-6.74l2.02 1.17a.07.07 0 0 1 .04.05v5.58a4.5 4.5 0 0 1-4.49 4.5Zm-9.66-4.12a4.47 4.47 0 0 1-.54-3.01l.14.09 4.78 2.76a.77.77 0 0 0 .78 0l5.84-3.37v2.33a.08.08 0 0 1-.03.06L9.74 19.95a4.5 4.5 0 0 1-6.14-1.64ZM2.34 7.9a4.49 4.49 0 0 1 2.37-1.97V11.6a.77.77 0 0 0 .39.68l5.81 3.35-2.02 1.17a.08.08 0 0 1-.07 0l-4.83-2.79A4.5 4.5 0 0 1 2.34 7.87Zm16.6 3.86-5.83-3.39L15.12 7.2a.08.08 0 0 1 .07 0l4.83 2.79a4.49 4.49 0 0 1-.68 8.1v-5.68a.79.79 0 0 0-.4-.65Zm2.01-3.02-.14-.09-4.77-2.78a.78.78 0 0 0-.79 0L9.41 9.23V6.9a.07.07 0 0 1 .03-.06l4.83-2.78a4.5 4.5 0 0 1 6.68 4.66ZM8.31 12.86l-2.02-1.16a.08.08 0 0 1-.04-.06V6.07a4.5 4.5 0 0 1 7.38-3.45l-.14.08-4.78 2.76a.8.8 0 0 0-.39.68l-.01 6.72Zm1.1-2.37 2.6-1.5 2.6 1.5v3l-2.6 1.5-2.6-1.5Z" />
      </svg>
    </span>
  );
}

/** Gemini's gradient spark on a white tile. */
export function GeminiMark({ className }: { className?: string }) {
  const id = "ai-mark-gemini-fill";
  return (
    <span
      className={cn(
        "border-line flex size-11 items-center justify-center rounded-xl border bg-white",
        className
      )}
      role="img"
      aria-label="Gemini"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-[62%]"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M12 24C12 18.627 8.373 14.25 3 12c5.373-2.25 9-6.627 9-12 0 5.373 3.627 9.75 9 12-5.373 2.25-9 6.627-9 12z"
          fill={`url(#${id})`}
        />
        <defs>
          <linearGradient
            id={id}
            x1="3"
            y1="2"
            x2="21"
            y2="22"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#4285F4" />
            <stop offset=".5" stopColor="#9B72CB" />
            <stop offset="1" stopColor="#D96570" />
          </linearGradient>
        </defs>
      </svg>
    </span>
  );
}

/** Fallback for any other MCP client. */
export function GenericAiMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "bg-muted text-foreground flex size-11 items-center justify-center rounded-xl",
        className
      )}
      role="img"
      aria-label="AI app"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-[55%] fill-current"
        aria-hidden="true"
      >
        <path d="M12 2l1.8 5.6L19.5 9.4l-5.7 1.8L12 17l-1.8-5.8L4.5 9.4l5.7-1.8L12 2Zm6.5 11 .9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6ZM5 14l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2Z" />
      </svg>
    </span>
  );
}

export type AiClientKind = "claude" | "chatgpt" | "gemini" | "other";

/** Which AI app is asking, from an OAuth client's registered name (same rule as content-pilot's hostKind). */
export const aiClientKind = (name: string): AiClientKind =>
  /claude|anthropic/i.test(name)
    ? "claude"
    : /chatgpt|openai/i.test(name)
      ? "chatgpt"
      : /gemini|google/i.test(name)
        ? "gemini"
        : "other";

export function AiMark({
  kind,
  className,
}: {
  kind: AiClientKind;
  className?: string;
}) {
  if (kind === "claude") return <ClaudeMark className={className} />;
  if (kind === "chatgpt") return <ChatGptMark className={className} />;
  if (kind === "gemini") return <GeminiMark className={className} />;
  return <GenericAiMark className={className} />;
}
