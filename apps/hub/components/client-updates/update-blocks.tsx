"use client";

import { Fragment, type ReactNode } from "react";
import { Check, Info, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import type {
  ClientUpdateAnswer,
  ClientUpdateBlock,
  QuestionBlock,
} from "@workspace/trpc/lib/client-updates-shared";
import { cn } from "@workspace/ui/lib/utils";

import { Input, Textarea } from "@/components/ds/ui/field";

const LINK_CLASS = "text-info-text underline decoration-info/30 underline-offset-2 transition-colors hover:text-info hover:decoration-info";

// [text](https://...) or a bare address: https://..., www...., or domain.com.
const LINK_RE =
  /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(?<![@\w.\/-])((?:https?:\/\/|www\.)[^\s<]+|[a-z0-9-]+\.(?:com|net|org|io|co|us|app|dev|biz|info)(?:\/[^\s<]*)?)(?![\w@-])/gi;

function linkify(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK_RE)) {
    let label = m[1] ?? m[3]!;
    let href = m[2] ?? m[3]!;
    let end = m.index + m[0].length;
    if (!m[1]) {
      // "visit example.com." keeps the period outside the link.
      const trail = /[.,;:!?)"']+$/.exec(label)?.[0] ?? "";
      label = label.slice(0, label.length - trail.length);
      href = label;
      end -= trail.length;
    }
    if (!/^https?:\/\//i.test(href)) href = `https://${href}`;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(
      <a key={`${keyBase}-${m.index}`} href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
        {label}
      </a>
    );
    last = end;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** **bold**, [text](https://...) and bare web addresses (blue, open in a new tab). Everything else is plain text. */
export function RichText({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(/\*\*(.+?)\*\*/g)) {
    if (m.index > last) parts.push(...linkify(text.slice(last, m.index), `t${last}`));
    parts.push(
      <strong key={`b${m.index}`} className="font-semibold text-ink">
        {linkify(m[1]!, `b${m.index}`)}
      </strong>
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(...linkify(text.slice(last), `t${last}`));
  return <>{parts.map((p, i) => <Fragment key={i}>{p}</Fragment>)}</>;
}

/** Read-only blocks: note, list, table. */
export function ContentBlock({ block }: { block: Exclude<ClientUpdateBlock, QuestionBlock> }) {
  if (block.type === "note") {
    if (!block.tone) {
      return (
        <p className="whitespace-pre-line text-sm leading-relaxed text-ink-3">
          <RichText text={block.text} />
        </p>
      );
    }
    const Icon = block.tone === "warning" ? TriangleAlert : Info;
    return (
      <div
        className={cn(
          "flex gap-2.5 rounded-control px-3.5 py-3 text-sm leading-relaxed",
          block.tone === "warning" ? "bg-warning-soft text-ink" : "bg-info-soft text-info-text"
        )}
      >
        <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p className="whitespace-pre-line">
          <RichText text={block.text} />
        </p>
      </div>
    );
  }
  if (block.type === "list") {
    const Tag = block.ordered ? "ol" : "ul";
    return (
      <Tag className={cn("flex flex-col gap-1.5 pl-5 text-sm leading-relaxed text-ink-3", block.ordered ? "list-decimal" : "list-disc")}>
        {block.items.map((item, i) => (
          <li key={i}>
            <RichText text={item} />
          </li>
        ))}
      </Tag>
    );
  }
  return (
    <div className="overflow-x-auto rounded-control border border-line">
      <table className="w-full text-left text-[13px]">
        <thead className="bg-sidebar text-xs font-medium text-dim">
          <tr>
            {block.columns.map((c, i) => (
              <th key={i} className="px-3.5 py-2.5 font-medium">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, r) => (
            <tr key={r} className="border-t border-divider">
              {block.columns.map((_, c) => (
                <td key={c} className="px-3.5 py-2.5 text-ink-3">
                  <RichText text={row[c] ?? ""} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type QuestionProps = {
  block: QuestionBlock;
  value: ClientUpdateAnswer | undefined;
  onChange: (value: ClientUpdateAnswer) => void;
  disabled: boolean;
};

/** Label (14/600) + hint, then the control for the question type. */
export function QuestionField({ block, value, onChange, disabled }: QuestionProps) {
  const labelId = `q-${block.id}`;
  return (
    <div className="flex flex-col gap-1.5" role="group" aria-labelledby={labelId}>
      <span id={labelId} className="text-sm font-semibold text-ink">
        <RichText text={block.label} />
      </span>
      {block.hint && (
        <span className="whitespace-pre-line text-[13px] text-dim">
          <RichText text={block.hint} />
        </span>
      )}
      <div className="mt-1">
        <Control block={block} value={value} onChange={onChange} disabled={disabled} />
      </div>
    </div>
  );
}

const str = (v: ClientUpdateAnswer | undefined) => (typeof v === "string" ? v : "");

function Control({ block, value, onChange, disabled }: QuestionProps) {
  switch (block.type) {
    case "text":
      return (
        <Input
          aria-labelledby={`q-${block.id}`}
          value={str(value)}
          placeholder={block.placeholder}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "textarea":
      return (
        <Textarea
          aria-labelledby={`q-${block.id}`}
          value={str(value)}
          placeholder={block.placeholder}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "choice":
      return (
        <PickOne
          name={block.id}
          options={block.options.map((o) => ({ value: o, label: o }))}
          other={block.other ? "Other" : undefined}
          value={str(value)}
          onChange={onChange}
          disabled={disabled}
        />
      );
    case "compare":
      return (
        <PickOne
          name={block.id}
          options={block.sources.map((s) => ({
            value: s.value,
            label: (
              <>
                <span className="text-dim">{s.name}:</span> <span className="font-medium text-ink">{s.value || "Not listed"}</span>
              </>
            ),
          }))}
          other="None of these"
          value={str(value)}
          onChange={onChange}
          disabled={disabled}
        />
      );
    case "checklist": {
      const picked = Array.isArray(value) ? value : [];
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          {block.options.map((o) => {
            const checked = picked.includes(o);
            return (
              <OptionCard
                key={o}
                kind="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={() => onChange(checked ? picked.filter((p) => p !== o) : [...picked, o])}
              >
                {o}
              </OptionCard>
            );
          })}
        </div>
      );
    }
    case "grid": {
      const grid = value && typeof value === "object" && !Array.isArray(value) ? value : {};
      const set = (row: string, col: string, v: string) =>
        onChange({ ...grid, [row]: { ...grid[row], [col]: v } });
      return (
        <div className="overflow-x-auto rounded-control border border-line">
          <table className="w-full min-w-[480px] text-left text-[13px]">
            <thead className="bg-sidebar text-xs text-dim">
              <tr>
                <th className="w-[200px] px-3.5 py-2.5 font-medium" />
                {block.columns.map((c) => (
                  <th key={c} className="px-2 py-2.5 font-medium">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row) => (
                <tr key={row} className="border-t border-divider">
                  <td className="px-3.5 py-2 font-medium text-ink"><RichText text={row} /></td>
                  {block.columns.map((col) => (
                    <td key={col} className="px-2 py-2">
                      <Input
                        aria-label={`${row}: ${col}`}
                        value={grid[row]?.[col] ?? ""}
                        disabled={disabled}
                        onChange={(e) => set(row, col, e.target.value)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
  }
}

const SPRING = { type: "spring", duration: 0.3, bounce: 0 } as const;

/** Whole-row clickable option: radio dot or checkbox tick scales in, the card tints coral. */
function OptionCard({
  kind,
  name,
  checked,
  disabled,
  onChange,
  children,
}: {
  kind: "radio" | "checkbox";
  name?: string;
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex min-h-11 cursor-pointer items-center gap-3 rounded-control border px-3.5 py-2.5 text-sm text-ink transition-colors duration-200",
        checked ? "border-coral bg-coral-soft/50" : "border-line bg-surface hover:border-line-hover hover:bg-sidebar",
        disabled && "pointer-events-none opacity-60"
      )}
    >
      <input
        type={kind}
        name={name}
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
      />
      <span
        aria-hidden
        className={cn(
          "grid size-[18px] shrink-0 place-items-center border transition-colors duration-200",
          "peer-focus-visible:ring-2 peer-focus-visible:ring-coral peer-focus-visible:ring-offset-2",
          kind === "radio" ? "rounded-full" : "rounded-[5px]",
          checked ? (kind === "radio" ? "border-coral bg-surface" : "border-coral bg-coral") : "border-line-strong bg-surface"
        )}
      >
        <AnimatePresence initial={false}>
          {checked &&
            (kind === "radio" ? (
              <motion.span
                key="dot"
                className="size-2.5 rounded-full bg-coral"
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0 }}
                transition={SPRING}
              />
            ) : (
              <motion.span
                key="tick"
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0, opacity: 0 }}
                transition={SPRING}
              >
                <Check className="size-3 text-ink" strokeWidth={3} />
              </motion.span>
            ))}
        </AnimatePresence>
      </span>
      <span className="min-w-0">{children}</span>
    </label>
  );
}

/** Option cards. The answer is the picked option's value, or the typed text when `other` is on. */
function PickOne({
  name,
  options,
  other,
  value,
  onChange,
  disabled,
}: {
  name: string;
  options: { value: string; label: ReactNode }[];
  other?: string;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
}) {
  const isOption = options.some((o) => o.value === value);
  const otherOn = !!other && value !== "" && !isOption;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map((o, i) => (
        <OptionCard
          key={i}
          kind="radio"
          name={name}
          checked={value !== "" && value === o.value}
          disabled={disabled}
          onChange={() => onChange(o.value)}
        >
          {o.label}
        </OptionCard>
      ))}
      {other && (
        // A space marks "other" picked before any text is typed.
        <OptionCard kind="radio" name={name} checked={otherOn} disabled={disabled} onChange={() => onChange(" ")}>
          {other}
        </OptionCard>
      )}
      <AnimatePresence initial={false}>
        {otherOn && (
          <motion.div
            key="other"
            className="col-span-full overflow-hidden"
            initial={{ height: 0, opacity: 0, filter: "blur(4px)" }}
            animate={{ height: "auto", opacity: 1, filter: "blur(0px)" }}
            exit={{ height: 0, opacity: 0, filter: "blur(4px)" }}
            transition={SPRING}
          >
            <div className="p-0.5">
              <Input
                autoFocus
                placeholder="Type the right answer"
                value={value.trimStart()}
                disabled={disabled}
                onChange={(e) => onChange(e.target.value || " ")}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
