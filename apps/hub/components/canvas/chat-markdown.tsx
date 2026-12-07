"use client";

import {
  Streamdown,
  useIsCodeFenceIncomplete,
  type ExtraProps,
} from "streamdown";

import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
} from "@workspace/ui/components/code-block";
import { useHighlightedCode } from "@workspace/ui/hooks/use-highlighted-code";

/**
 * Assistant reply renderer: Streamdown parses the (possibly incomplete)
 * markdown as it streams; fenced code goes to the shadcn Code Block. Table /
 * code controls and the link-safety modal are off so the chat behaves like the
 * old plain-text bubble (links open directly).
 */
export function ChatMarkdown({
  text,
  streaming,
}: {
  text: string;
  streaming?: boolean;
}) {
  return (
    <Streamdown
      className="min-w-0 text-[13px] leading-relaxed"
      components={components}
      controls={false}
      linkSafety={{ enabled: false }}
      isAnimating={streaming}
      caret="block"
    >
      {text}
    </Streamdown>
  );
}

// Streamdown sets `data-block` on fenced code only, so inline code stays inline.
function MarkdownCode({
  className,
  children,
  ...props
}: React.ComponentProps<"code"> & ExtraProps) {
  if (!("data-block" in props)) {
    return (
      <code className="bg-muted rounded-sm px-1 py-0.5 font-mono text-[0.9em]">
        {children}
      </code>
    );
  }
  const language = /language-(\S+)/.exec(className ?? "")?.[1] ?? "";
  return (
    <MarkdownCodeBlock
      code={typeof children === "string" ? children : ""}
      language={language}
    />
  );
}

function MarkdownCodeBlock({
  code,
  language,
}: {
  code: string;
  language: string;
}) {
  // Copy is disabled until the closing fence arrives.
  const incomplete = useIsCodeFenceIncomplete();
  const lines = useHighlightedCode(code, language);
  return (
    <CodeBlock size="sm" className="my-1.5">
      <CodeBlockHeader>
        <CodeBlockTitle>{language || "text"}</CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton value={code} disabled={incomplete} />
        </CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent wrap className="max-h-64">
        {lines.map((line, index) => (
          <CodeBlockLine key={index}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  );
}

// Stable identity: Streamdown is memoized on its props.
const components = { code: MarkdownCode };
