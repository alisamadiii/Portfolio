"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDropzone } from "react-dropzone";
import { toast } from "sonner";

import { Bubble, BubbleContent } from "@workspace/ui/components/bubble";
import { Button } from "@workspace/ui/components/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui/components/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@workspace/ui/components/input-group";
import {
  Message,
  MessageContent,
  MessageFooter,
} from "@workspace/ui/components/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@workspace/ui/components/message-scroller";
import { Spinner } from "@workspace/ui/components/spinner";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@workspace/ui/components/trace";
import { cn } from "@workspace/ui/lib/utils";

import { useTRPC } from "@workspace/trpc/client";
import type { Feature } from "@workspace/trpc/lib/payment/plans";

import { canPublishRole } from "@/lib/authz-shared";
import { track } from "@/lib/posthog";
import { shrinkImage } from "@/lib/shrink-image";
import { handleCmsError, SUBSCRIPTION_REQUIRED_EVENT } from "@/lib/trpc-errors";
import { usePublishSession } from "@/hooks/use-publish-session";
import { useRepo } from "@/hooks/use-repo";
import { formatResetsIn, useUsage } from "@/hooks/use-usage";
import {
  useSessionEvents,
  type CommitActivity,
  type MessageRun,
  type ToolActivity,
} from "@/hooks/use-session-events";
import {
  useSessionTranscript,
  type TranscriptMessage,
} from "@/hooks/use-session-transcript";

import { AiInfoDialog } from "@/components/canvas/ai-info-dialog";
import {
  useCanvasEditor,
  type PickedElement,
  type SessionEndReason,
} from "@/components/canvas/canvas-editor-context";
import { ChatMarkdown } from "@/components/canvas/chat-markdown";
import {
  AttachmentThumbs,
  AttachmentTray,
  MAX_ATTACHMENTS,
  UPLOAD_MESSAGES,
  type StagedAttachment,
} from "@/components/canvas/composer-attachments";
import { FileDiffButton } from "@/components/canvas/file-diff-dialog";
import { McpBadge } from "@/components/canvas/mcp-badge";
import { sessionChangesQueryKey } from "@/components/canvas/session-changes-dialog";
import { SkillChips } from "@/components/canvas/skill-chips";
import {
  filterSkills,
  SlashSkillsMenu,
  useSlashMenuSelection,
  type SessionSkill,
} from "@/components/canvas/slash-skills-menu";
import {
  ArrowUp,
  Check,
  CircleCheck,
  Copy,
  Loader2,
  MousePointerClick,
  PaintbrushSparkle,
  Paperclip,
  Square,
  TriangleAlert,
  Users,
  X,
} from "@/components/icon";
import Link from "next/link";
import { Gauge } from "lucide-react";
import { RequestDialog } from "@workspace/ui/custom/request-dialog";

/**
 * Right-sidebar chat for live-preview AI sessions. The client talks to Claude
 * while watching the canvas preview update via HMR. Built on the shadcn AI
 * Elements primitives (message / bubble / message-scroller / trace /
 * input-group) with Streamdown for the reply markdown: tool activity streams
 * as trace lines, then collapses into an "N steps" trace per exchange.
 */

const pilotUrl = (process.env.NEXT_PUBLIC_CONTENT_PILOT_URL ?? "").replace(
  /\/+$/,
  ""
);

/**
 * Page + clicked-element context prepended to the AI prompt (never shown in the
 * transcript). The viewed page is always attached; a picked element adds its
 * exact source ref so the AI edits the right file without scanning the repo.
 */
export function buildContext(
  page: { path: string; url: string | null } | null,
  picked: PickedElement | null,
  canPublish = true
): string | undefined {
  const lines: string[] = [];
  const pageRef = picked?.pageUrl || page?.url || page?.path;
  if (pageRef) lines.push(`The client is editing this page: ${pageRef}`);
  if (picked) {
    if (picked.sourceRef)
      lines.push(`They clicked an element — source: ${picked.sourceRef}`);
    if (picked.elementText)
      lines.push(`Element content: "${picked.elementText}"`);
    lines.push(
      "Focus the change on that element; do not search the rest of the repo unless needed."
    );
  }
  // Content-editors can chat but not publish (the hub's publish procedure is
  // full-access only). Told up front so the AI answers instead of calling a
  // tool the hub would refuse.
  if (!canPublish) {
    lines.push(
      "This account cannot publish; only the site owner can. If asked to publish, say that and do not call publish."
    );
  }
  return lines.length ? lines.join("\n") : undefined;
}

// Turn the API's zod validation payload into something a client can act on.
// The common one is a pasted message that blows past the length cap.
function messageErrorText(
  body: {
    error?: string;
    issues?: { code?: string; maximum?: number; path?: string[] }[];
  } | null
): string {
  const issue = body?.issues?.[0];
  if (issue) {
    const field = issue.path?.[0];
    if (issue.code === "too_big" && field === "content") {
      return `Your message is too long (max ${issue.maximum?.toLocaleString() ?? ""} characters). Shorten it and try again.`;
    }
    if (issue.code === "too_small" && field === "content") {
      return "Write a message before sending.";
    }
    if (field === "attachments") {
      return "One of your attachments is invalid. Re-add it and try again.";
    }
  }
  if (body?.error && body.error !== "Invalid body") return body.error;
  return "Could not send your request.";
}

/** content-pilot's 402 `limit_reached` body: the plan's edit cap for this project. */
type EditLimitInfo = {
  scope: "day" | "month";
  used: { day: number; month: number };
  limit: { day: number | null; month: number | null };
  /** ISO timestamp when the tripped window resets. */
  resetsAt: string;
};

class EditLimitError extends Error {
  constructor(public info: EditLimitInfo) {
    super("Edit limit reached");
  }
}

const isEditLimitBody = (body: unknown): body is EditLimitInfo & { code: "limit_reached" } => {
  const b = body as Partial<EditLimitInfo & { code: string }> | null;
  return (
    !!b &&
    b.code === "limit_reached" &&
    typeof b.resetsAt === "string" &&
    !!b.used &&
    !!b.limit &&
    (b.scope === "day" || b.scope === "month")
  );
};

const shortText = (value: string, max = 40) =>
  value.length > max ? value.slice(0, max).trimEnd() + "…" : value;

/** Compact display for a long URL: host + a trimmed path. */
const shortenUrl = (url: string) => {
  try {
    const u = new URL(url);
    const tail = (u.pathname + u.search).replace(/\/$/, "");
    return u.host + (tail.length > 20 ? tail.slice(0, 20) + "…" : tail);
  } catch {
    return url.length > 42 ? url.slice(0, 42) + "…" : url;
  }
};

/**
 * Render the user's plain text, turning long URLs into short underlined links
 * (assistant replies are markdown and go through ChatMarkdown instead).
 */
const linkify = (text: string): React.ReactNode[] =>
  text.split(/(https?:\/\/[^\s]+)/g).map((part, index) =>
    /^https?:\/\//.test(part) ? (
      <a
        key={index}
        href={part}
        target="_blank"
        rel="noreferrer"
        title={part}
        className="decoration-primary-foreground/50 font-medium [overflow-wrap:anywhere] underline underline-offset-2"
      >
        {shortenUrl(part)}
      </a>
    ) : (
      <span key={index}>{part}</span>
    )
  );

const formatTime = (iso: string) => {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
};

const compact = (value: number) =>
  value >= 1000 ? `${(value / 1000).toFixed(1)}k` : `${value}`;

/**
 * Compact token total for a turn, e.g. "1.2k tokens" / "840 tokens". Cache
 * reads are counted inside input but cost a fraction, so a resumed run's
 * big number gets a "· 230k cached" qualifier.
 */
const formatTokens = (
  input: number | null,
  output: number | null,
  cached?: number | null
) => {
  const total = (input ?? 0) + (output ?? 0);
  if (!total) return null;
  const label = `${compact(total)} tokens`;
  return cached ? `${label} · ${compact(cached)} cached` : label;
};

/** Small time + copy (+ token count) row shown under a persisted bubble. */
function MessageMeta({
  createdAt,
  content,
  tokens,
}: {
  createdAt: string;
  content: string;
  /** Turn's token usage, shown beside copy (assistant side only). */
  tokens?: string | null;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="text-muted-foreground/60 flex items-center gap-1 text-[10.5px] font-normal group-data-[align=end]/message:flex-row-reverse">
      <span className="tabular-nums">{formatTime(createdAt)}</span>
      <button
        type="button"
        aria-label="Copy message"
        className="hover:text-foreground rounded p-0.5 transition-colors"
        onClick={() => {
          navigator.clipboard?.writeText(content).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        }}
      >
        {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
      </button>
      {tokens && <span className="tabular-nums">{tokens}</span>}
    </div>
  );
}

export function SessionChatPanel({
  onTurnEnd,
}: {
  /** Fires when the AI finishes a turn (busy → idle). The phone layout uses it to flag the preview. */
  onTurnEnd?: () => void;
} = {}) {
  const {
    projectId,
    session,
    editToken,
    capacityMessage,
    previewError,
    previewTimedOut,
    lastEnded,
    noteSessionEnded,
    retryStart,
    currentPage,
    pickedElement,
    clearPickedElement,
  } = useCanvasEditor();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { myRole } = useRepo();
  const canPublish = canPublishRole(myRole);

  const sessionQueryKey = trpc.cms.previewSession.get.queryOptions({
    projectId,
  }).queryKey;
  const invalidateSession = () =>
    queryClient.invalidateQueries({ queryKey: sessionQueryKey });

  const [capacityBlocked, setCapacityBlocked] = useState<string | null>(null);

  // The plan's AI-edit caps (one message = one edit). content-pilot enforces
  // them with a 402 `limit_reached`; the hub also knows today's numbers from
  // usage.get, so a reload shows the pane before a send fails. Admins are
  // never capped (their token carries no limits).
  const usage = useUsage(projectId);
  const [editLimit, setEditLimit] = useState<EditLimitInfo | null>(null);
  const limitedFromUsage = Boolean(
    usage.data &&
      !usage.data.exempt &&
      ((usage.data.edits.day.limit !== null &&
        usage.data.edits.day.used !== null &&
        usage.data.edits.day.used >= usage.data.edits.day.limit) ||
        (usage.data.edits.month.limit !== null &&
          usage.data.edits.month.used !== null &&
          usage.data.edits.month.used >= usage.data.edits.month.limit))
  );
  const limited = Boolean(editLimit) || limitedFromUsage;
  const limitInfo: EditLimitInfo | null =
    editLimit ??
    (limitedFromUsage && usage.data
      ? {
          scope:
            usage.data.edits.day.limit !== null &&
            (usage.data.edits.day.used ?? 0) >= usage.data.edits.day.limit
              ? "day"
              : "month",
          used: { day: usage.data.edits.day.used ?? 0, month: usage.data.edits.month.used ?? 0 },
          limit: { day: usage.data.edits.day.limit, month: usage.data.edits.month.limit },
          resetsAt:
            usage.data.edits.day.limit !== null &&
            (usage.data.edits.day.used ?? 0) >= usage.data.edits.day.limit
              ? usage.data.resetsAt.day
              : usage.data.resetsAt.month,
        }
      : null);
  // The 402 state clears itself when its window resets.
  useEffect(() => {
    if (!editLimit) return;
    const ms = new Date(editLimit.resetsAt).getTime() - Date.now();
    const timer = setTimeout(() => {
      setEditLimit(null);
      void usage.invalidate();
    }, Math.max(1_000, Math.min(ms, 2_147_000_000)));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editLimit?.resetsAt]);
  const startMutation = useMutation(
    trpc.cms.previewSession.start.mutationOptions({
      onSuccess: () => {
        setCapacityBlocked(null);
        invalidateSession();
      },
      onError: (error) => {
        // All preview slots busy → educate in-panel instead of a bare toast.
        if (error.data?.code === "TOO_MANY_REQUESTS") {
          setCapacityBlocked(error.message);
        } else {
          // PAYMENT_REQUIRED opens the purchase dialog.
          toast.error(handleCmsError(error, error.message));
        }
      },
    })
  );
  const closeMutation = useMutation(
    trpc.cms.previewSession.close.mutationOptions({
      onSuccess: () => {
        noteSessionEnded("closed");
        invalidateSession();
        toast.success("Session discarded");
      },
      onError: (error) => toast.error(error.message),
    })
  );
  // Same mutation as the header Publish button; run when the AI's publish
  // tool fires (session-action event below).
  const publishMutation = usePublishSession();
  // Transcript straight from content-pilot — shared with the header's
  // session actions via the same query key.
  const transcriptQuery = useSessionTranscript(session?.id, editToken);

  const { runs, reconnect: reconnectEvents } = useSessionEvents({
    sessionId: session?.id ?? null,
    editToken,
    sessionStatus: session?.status ?? null,
    onMessageDone: () => {
      void transcriptQuery.refetch();
      // The Changes dialog is git-backed — a finished turn may have landed
      // a commit, so its file list is stale now.
      void queryClient.invalidateQueries({
        queryKey: sessionChangesQueryKey(session?.id),
      });
    },
    onSessionChange: invalidateSession,
    // The AI called publish / end_session (intent only on the pilot side);
    // the hub's own procedures do the work so role checks, the ai-chat gate
    // and GitHub branch cleanup stay in one place.
    onSessionAction: (action) => {
      if (!session) return;
      if (action === "publish") {
        if (!canPublish) {
          toast.error(
            "Only the site owner can publish. Ask them to click Publish."
          );
          return;
        }
        publishMutation.mutate({ projectId, sessionId: session.id });
        return;
      }
      closeMutation.mutate({ projectId, sessionId: session.id });
    },
  });

  const cancelMutation = useMutation(
    trpc.cms.previewSession.cancel.mutationOptions({
      onSuccess: () => void transcriptQuery.refetch(),
      onError: (error) => toast.error(error.message),
    })
  );

  const sendMutation = useMutation({
    mutationFn: async ({
      content,
      context,
      attachments,
    }: {
      content: string;
      context?: string;
      attachments?: { id: string; description: string }[];
    }) => {
      const res = await fetch(
        `${pilotUrl}/api/v1/sessions/${session!.id}/messages`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${editToken}`,
          },
          body: JSON.stringify({
            content,
            ...(context ? { context } : {}),
            ...(attachments?.length ? { attachments } : {}),
          }),
        }
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
          code?: string;
          issues?: { code?: string; maximum?: number; path?: string[] }[];
        } | null;
        // Match on the code, never the status alone: a 402 for a missing
        // plan feature still goes through the purchase dialog path.
        if (res.status === 402 && isEditLimitBody(body)) throw new EditLimitError(body);
        throw new Error(messageErrorText(body));
      }
    },
    onSuccess: () => {
      if (projectId) track("editor_message_sent", { project_id: projectId, surface: "hub" });
      clearPickedElement();
      void transcriptQuery.refetch();
      // A message revives a paused session server-side; the event stream was
      // closed while it slept, so reopen it now (no-op when already live) and
      // fast-poll the status through the boot.
      reconnectEvents();
      invalidateSession();
    },
  });

  const [input, setInput] = useState("");

  // Chat image uploads: shrunk in the browser, posted straight to content-pilot
  // on selection, then sent by id with the message. The AI never sees the
  // pixels, only the required description, so the tray is part of composing.
  const [attachments, setAttachments] = useState<StagedAttachment[]>([]);
  const [attachNotice, setAttachNotice] = useState<string | null>(null);
  const [triedSend, setTriedSend] = useState(false);
  const patchAttachment = (key: string, patch: Partial<StagedAttachment>) =>
    setAttachments((current) =>
      current.map((item) => (item.key === key ? { ...item, ...patch } : item))
    );
  // Object URLs: revoked on explicit removal / failed prep here, on transcript
  // match for sent ones (prune effect below), and on unmount for leftovers.
  const removeAttachment = (key: string) =>
    setAttachments((current) => {
      for (const item of current) {
        if (item.key === key) URL.revokeObjectURL(item.previewUrl);
      }
      return current.filter((item) => item.key !== key);
    });
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;
  useEffect(
    () => () => {
      for (const item of attachmentsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    },
    []
  );
  const uploadMutation = useMutation({
    mutationFn: async (file: {
      blob: Blob;
      fileName: string;
      width: number;
      height: number;
    }) => {
      const form = new FormData();
      form.append("file", file.blob, file.fileName);
      form.append("width", String(file.width));
      form.append("height", String(file.height));
      form.append("originalName", file.fileName);
      // Raw fetch: the browser sets the multipart boundary; content-pilot is
      // not the hub backend, so no api instance here.
      const res = await fetch(
        `${pilotUrl}/api/v1/sessions/${session!.id}/uploads`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${editToken}` },
          body: form,
        }
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? "Upload failed.");
      }
      return (await res.json()) as {
        id: string;
        width: number;
        height: number;
      };
    },
  });
  const addFiles = (files: File[]) => {
    if (!files.length || !session || !editToken) return;
    const room = MAX_ATTACHMENTS - attachments.length;
    if (room <= 0) {
      setAttachNotice(UPLOAD_MESSAGES.tooMany);
      return;
    }
    if (files.length > room) setAttachNotice(UPLOAD_MESSAGES.tooMany);
    for (const file of files.slice(0, room)) {
      const key = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setAttachments((current) => [
        ...current,
        {
          key,
          previewUrl: URL.createObjectURL(file),
          fileName: file.name,
          status: "preparing",
          description: "",
        },
      ]);
      void (async () => {
        const shrunk = await shrinkImage(file);
        if (!shrunk.ok) {
          removeAttachment(key);
          setAttachNotice(
            shrunk.reason === "too-large"
              ? UPLOAD_MESSAGES.tooLarge
              : shrunk.reason === "svg"
                ? UPLOAD_MESSAGES.svg
                : shrunk.reason === "heic"
                  ? UPLOAD_MESSAGES.heic
                  : shrunk.reason === "not-image"
                    ? UPLOAD_MESSAGES.notImage
                    : UPLOAD_MESSAGES.decode
          );
          return;
        }
        patchAttachment(key, {
          status: "uploading",
          fileName: shrunk.fileName,
        });
        try {
          const uploaded = await uploadMutation.mutateAsync({
            blob: shrunk.blob,
            fileName: shrunk.fileName,
            width: shrunk.width,
            height: shrunk.height,
          });
          patchAttachment(key, {
            status: "ready",
            id: uploaded.id,
            width: uploaded.width,
            height: uploaded.height,
          });
        } catch (error) {
          patchAttachment(key, {
            status: "error",
            error: (error as Error).message,
          });
        }
      })();
    }
  };
  const uploadsInFlight = attachments.some(
    (item) => item.status === "preparing" || item.status === "uploading"
  );
  const attachmentsBlocked =
    uploadsInFlight ||
    attachments.some(
      (item) =>
        item.status === "error" ||
        (item.status === "ready" && !item.description.trim())
    );
  // Pick + drop via react-dropzone; deliberately no drag-over styling.
  const dropzone = useDropzone({
    accept: { "image/*": [] },
    multiple: true,
    maxFiles: MAX_ATTACHMENTS,
    noClick: true,
    noKeyboard: true,
    onDrop: (accepted, rejected) => {
      if (rejected.length) {
        setAttachNotice(
          rejected.some((r) =>
            r.errors.some((e) => e.code === "too-many-files")
          )
            ? UPLOAD_MESSAGES.tooMany
            : UPLOAD_MESSAGES.notImage
        );
      }
      if (accepted.length) addFiles(accepted);
    },
  });

  // The textarea grows with its content via field-sizing (capped by max-h).
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Picking an element in design mode means the user is about to describe a
  // change to it — drop the cursor straight into the composer so they can type.
  useEffect(() => {
    if (pickedElement) textareaRef.current?.focus();
  }, [pickedElement]);

  // "/" skills menu: the client repo's .claude/skills, listed by content-pilot
  // from the workspace clone. A selected skill just becomes "/name " in the
  // message — the Agent SDK resolves it from the repo itself.
  const skillsQuery = useQuery({
    queryKey: ["preview-session-skills", session?.id],
    enabled: Boolean(session?.id && editToken && pilotUrl),
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<SessionSkill[]> => {
      const res = await fetch(
        `${pilotUrl}/api/v1/sessions/${session!.id}/skills`,
        { headers: { Authorization: `Bearer ${editToken}` } }
      );
      if (!res.ok) return [];
      const body = (await res.json()) as { skills?: SessionSkill[] };
      return body.skills ?? [];
    },
  });
  const skills = skillsQuery.data ?? [];
  const slashMatch = /^\/(\S*)$/.exec(input);
  const slashQuery = slashMatch?.[1] ?? null;
  const slashItems =
    slashQuery !== null ? filterSkills(skills, slashQuery) : [];
  const slashOpen = slashQuery !== null && slashItems.length > 0;
  const { selectedIndex, move } = useSlashMenuSelection(
    slashItems.length,
    slashQuery ?? ""
  );
  const pickSkill = (name: string) => {
    setInput(`/${name} `);
  };

  // Optimistic sends: the user bubble appears instantly; each entry is dropped
  // once the transcript refetch returns a matching user message (or the send
  // fails). Synthetic ids are negative so they never collide with real ones.
  const [pendingSends, setPendingSends] = useState<
    {
      key: number;
      content: string;
      at: number;
      attachments: {
        id: string;
        previewUrl: string;
        originalName: string;
        width: number;
        height: number;
      }[];
    }[]
  >([]);
  const rawMessages = transcriptQuery.data?.messages ?? [];
  const messages: TranscriptMessage[] = [
    ...rawMessages,
    ...pendingSends
      .filter(
        (pending) =>
          !rawMessages.some(
            (message) =>
              message.role === "user" &&
              message.content === pending.content &&
              new Date(message.createdAt).getTime() >= pending.at - 5_000
          )
      )
      .map((pending) => ({
        id: -pending.key,
        role: "user" as const,
        content: pending.content,
        status: "queued" as const,
        commitSha: null,
        error: null,
        createdAt: new Date(pending.at).toISOString(),
        inputTokens: null,
        outputTokens: null,
        attachments: pending.attachments.map(
          ({ id, originalName, width, height }) => ({
            id,
            originalName,
            width,
            height,
          })
        ),
      })),
  ];
  // Local previews for optimistic bubbles; once the transcript row lands the
  // bubble switches to the server copy and the object URL is revoked.
  const pendingPreviewById = new Map<string, string>();
  for (const pending of pendingSends) {
    for (const attachment of pending.attachments) {
      pendingPreviewById.set(attachment.id, attachment.previewUrl);
    }
  }
  // Prune matched entries so the list doesn't rescan forever.
  useEffect(() => {
    setPendingSends((current) => {
      const matched = (pending: (typeof current)[number]) =>
        rawMessages.some(
          (message) =>
            message.role === "user" &&
            message.content === pending.content &&
            new Date(message.createdAt).getTime() >= pending.at - 5_000
        );
      for (const pending of current) {
        if (!matched(pending)) continue;
        for (const attachment of pending.attachments) {
          URL.revokeObjectURL(attachment.previewUrl);
        }
      }
      return current.filter((pending) => !matched(pending));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transcriptQuery.dataUpdatedAt]);
  const thumbSrc = (id: string) =>
    pendingPreviewById.get(id) ??
    `${pilotUrl}/api/v1/sessions/${session?.id}/uploads/${id}?token=${encodeURIComponent(editToken)}`;

  const busy = messages.some(
    (message) =>
      message.role === "user" &&
      (message.status === "queued" || message.status === "running")
  );

  // Tell the shell when a turn ends (busy flips back to idle).
  const wasBusy = useRef(false);
  const onTurnEndRef = useRef(onTurnEnd);
  onTurnEndRef.current = onTurnEnd;
  useEffect(() => {
    if (wasBusy.current && !busy) onTurnEndRef.current?.();
    wasBusy.current = busy;
  }, [busy]);

  // Messages queue server-side while the preview boots (and revive a paused
  // session), so the composer only locks for broken/finished sessions.
  const TERMINAL_STATUSES = ["failed", "closed", "published", "expired"];
  const canSend = Boolean(
    session && !TERMINAL_STATUSES.includes(session.status) && !limited
  );
  // While the AI is working we don't queue more tasks — the send button turns
  // into a pause control (below) instead.
  const pause = () => {
    if (!session || cancelMutation.isPending) return;
    cancelMutation.mutate({ projectId, sessionId: session.id });
  };

  // `text` = one-click sends (skill chips); otherwise the composer input.
  const send = (text?: string) => {
    const fromInput = text === undefined;
    const content = (text ?? input).trim();
    if (!content || sendMutation.isPending || !canSend || busy) return;
    // Images ride along only with a typed message; chip sends carry none.
    const ready = fromInput
      ? attachments.filter((item) => item.status === "ready")
      : [];
    if (fromInput && attachmentsBlocked) {
      setTriedSend(true);
      return;
    }
    // AI chat is plan-gated: no edit token means the plan lacks "ai-chat"
    // (the mint is skipped or 402s), so open the purchase dialog instead of
    // posting with a dead token.
    if (!editToken) {
      window.dispatchEvent(
        new CustomEvent(SUBSCRIPTION_REQUIRED_EVENT, {
          detail: { feature: "ai-chat" satisfies Feature },
        })
      );
      return;
    }
    const key = Date.now();
    // Optimistic: bubble + cleared input immediately; restored on failure.
    // The bubble takes over the preview URLs until the transcript row lands.
    setPendingSends((current) => [
      ...current,
      {
        key,
        content,
        at: key,
        attachments: ready.map((item) => ({
          id: item.id!,
          previewUrl: item.previewUrl,
          originalName: item.fileName,
          width: item.width ?? 0,
          height: item.height ?? 0,
        })),
      },
    ]);
    // Chip sends leave a half-typed draft alone.
    if (fromInput) {
      setInput("");
      setAttachments([]);
      setTriedSend(false);
      setAttachNotice(null);
    }
    sendMutation.mutate(
      {
        content,
        context: buildContext(currentPage, pickedElement, canPublish),
        attachments: ready.map((item) => ({
          id: item.id!,
          description: item.description.trim(),
        })),
      },
      {
        onError: (error) => {
          setPendingSends((current) =>
            current.filter((pending) => pending.key !== key)
          );
          if (fromInput) {
            setInput(content);
            setAttachments(ready);
          }
          if (error instanceof EditLimitError) {
            // Not a toast: the composer turns into the limit pane.
            setEditLimit(error.info);
            void usage.invalidate();
            return;
          }
          toast.error(error.message);
        },
      }
    );
  };

  return (
    <MessageScrollerProvider autoScroll>
      <div className="flex h-full flex-col">
        {/* Header — the chat is the editor's primary surface, never closable. */}
        <div className="flex h-10 shrink-0 items-center gap-2 border-b px-3">
          <span className="text-[13px] font-semibold">Edit with AI</span>
          <SessionStatusPill session={session} />
          <AiInfoDialog />
        </div>

        {!session ? (
          previewError ? (
            <ErrorPane
              message={previewError}
              retrying={startMutation.isPending}
              onRetry={retryStart}
            />
          ) : (capacityMessage ?? capacityBlocked) ? (
            <CapacityPane
              message={capacityMessage ?? capacityBlocked ?? ""}
              retrying={startMutation.isPending}
              onRetry={() => {
                setCapacityBlocked(null);
                retryStart();
              }}
            />
          ) : (
            // Auto-start fires on project open — no start button, just boot state.
            <BootPane status="starting" ended={lastEnded} />
          )
        ) : previewTimedOut ? (
          <ErrorPane
            message="The preview is taking longer than expected to start. It may be having trouble booting."
            retrying={startMutation.isPending}
            onRetry={retryStart}
          />
        ) : session.status === "failed" ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <TriangleAlert className="text-destructive size-6" />
            <p className="text-muted-foreground text-[13px] leading-relaxed">
              {session.error ?? "The preview could not start."}
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                closeMutation.mutate({ projectId, sessionId: session.id })
              }
            >
              Close session
            </Button>
          </div>
        ) : (
          <>
            {/* Booting/waking states keep the transcript + composer usable —
              messages queue server-side and run once the preview is ready. */}
            {session.status !== "ready" && (
              <StatusBanner status={session.status} />
            )}
            {/* Transcript */}
            <div className="min-h-0 flex-1">
              {messages.length === 0 ? (
                <Empty className="h-full p-6">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <PaintbrushSparkle />
                    </EmptyMedia>
                    <EmptyTitle className="text-[15px]">
                      Describe a change
                    </EmptyTitle>
                    <EmptyDescription className="text-[13px]">
                      Watch it happen live in the preview — nothing goes on your
                      site until you publish.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <MessageScroller>
                  <MessageScrollerViewport>
                    <MessageScrollerContent
                      aria-busy={busy}
                      className="gap-3 p-3 pb-34 max-lg:pb-3"
                    >
                      {messages.map((message, index) => {
                        if (message.role === "user") {
                          return (
                            <MessageScrollerItem
                              key={message.id}
                              messageId={String(message.id)}
                              scrollAnchor
                            >
                              <UserExchange
                                message={message}
                                run={runs.get(message.id)}
                                thumbSrc={thumbSrc}
                                sessionId={session?.id ?? ""}
                                editToken={editToken}
                              />
                            </MessageScrollerItem>
                          );
                        }
                        // Usage is stored on the user message that drove this
                        // reply (the row right before it) — surface it beside
                        // the copy icon.
                        const prev = messages[index - 1];
                        const tokens =
                          prev?.role === "user"
                            ? formatTokens(
                                prev.inputTokens,
                                prev.outputTokens,
                                prev.cacheReadTokens
                              )
                            : null;
                        return (
                          <MessageScrollerItem
                            key={message.id}
                            messageId={String(message.id)}
                          >
                            <Message>
                              <MessageContent>
                                <Bubble variant="muted" className="max-w-[85%]">
                                  <BubbleContent>
                                    <ChatMarkdown text={message.content} />
                                  </BubbleContent>
                                </Bubble>
                                <MessageFooter className="px-1">
                                  <MessageMeta
                                    createdAt={message.createdAt}
                                    content={message.content}
                                    tokens={tokens}
                                  />
                                </MessageFooter>
                              </MessageContent>
                            </Message>
                          </MessageScrollerItem>
                        );
                      })}
                    </MessageScrollerContent>
                  </MessageScrollerViewport>
                  <MessageScrollerButton />
                </MessageScroller>
              )}
            </div>

            {/* Composer */}
            <div className="mb-8 shrink-0 border-t p-2.5 max-lg:mb-0 max-lg:pb-[max(env(safe-area-inset-bottom),10px)]">
              <McpBadge />
              {limited && limitInfo ? (
                <LimitPane info={limitInfo} upgradeTo={usage.data?.upgradeTo ?? null} />
              ) : (
              <>
              <SkillChips
                skills={skills}
                disabled={busy || !canSend || sendMutation.isPending}
                onRun={(name) => send(`/${name}`)}
              />
              {pickedElement && (
                <div className="bg-primary/10 text-primary mb-2 flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px]">
                  <MousePointerClick className="size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">
                    {pickedElement.elementText
                      ? `“${shortText(pickedElement.elementText)}”`
                      : "Selected element"}
                    <span className="text-primary/60">
                      {" · "}
                      {pickedElement.pagePath}
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label="Clear selection"
                    className="hover:bg-primary/20 shrink-0 rounded p-0.5"
                    onClick={clearPickedElement}
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              )}
              <div className="relative">
                {slashOpen && (
                  <SlashSkillsMenu
                    query={slashQuery ?? ""}
                    skills={skills}
                    selectedIndex={selectedIndex}
                    onSelect={pickSkill}
                  />
                )}
                {/* The slash menu sits outside the group so it isn't clipped. */}
                <InputGroup
                  {...dropzone.getRootProps({ tabIndex: -1 })}
                  className="rounded-lg shadow-sm"
                >
                  {/* Wrapped so the group's `>input` selectors ignore it. */}
                  <span className="hidden">
                    <input {...dropzone.getInputProps()} />
                  </span>
                  {(attachments.length > 0 || attachNotice) && (
                    <InputGroupAddon
                      align="block-start"
                      className="h-auto border-0 bg-transparent"
                      onClick={() => textareaRef.current?.focus()}
                    >
                      <AttachmentTray
                        items={attachments}
                        onRemove={removeAttachment}
                        onDescribe={(key, description) =>
                          patchAttachment(key, { description })
                        }
                        showMissing={triedSend}
                        notice={attachNotice}
                        onDismissNotice={() => setAttachNotice(null)}
                      />
                    </InputGroupAddon>
                  )}
                  <InputGroupTextarea
                    ref={textareaRef}
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    onPaste={(event) => {
                      const files = Array.from(
                        event.clipboardData?.files ?? []
                      );
                      if (!files.length) return;
                      event.preventDefault();
                      const images = files.filter((file) =>
                        file.type.startsWith("image/")
                      );
                      if (images.length !== files.length) {
                        setAttachNotice(UPLOAD_MESSAGES.notImage);
                      }
                      if (images.length) addFiles(images);
                    }}
                    onKeyDown={(event) => {
                      if (slashOpen) {
                        if (event.key === "ArrowUp") {
                          event.preventDefault();
                          move(-1);
                          return;
                        }
                        if (event.key === "ArrowDown") {
                          event.preventDefault();
                          move(1);
                          return;
                        }
                        if (event.key === "Enter" || event.key === "Tab") {
                          event.preventDefault();
                          const picked = slashItems[selectedIndex];
                          if (picked) pickSkill(picked.name);
                          return;
                        }
                        if (event.key === "Escape") {
                          event.preventDefault();
                          setInput("");
                          return;
                        }
                      }
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        send();
                      }
                    }}
                    placeholder={
                      attachments.length
                        ? "Tell the AI what to do with the image"
                        : 'e.g. "Change the hero headline to…" or "Remove the first FAQ on the About page"'
                    }
                    rows={1}
                    className="max-h-40 min-h-11 px-3 pt-2.5 pb-0 text-[13px] max-md:text-base"
                  />
                  <InputGroupAddon
                    align="block-end"
                    className="h-auto border-0 bg-transparent px-2 pb-2"
                    onClick={() => textareaRef.current?.focus()}
                  >
                    <InputGroupButton
                      size="icon-xs"
                      variant="ghost"
                      aria-label="Attach images"
                      title="Attach images"
                      className="text-muted-foreground hover:text-foreground rounded-full"
                      disabled={
                        !canSend ||
                        !editToken ||
                        attachments.length >= MAX_ATTACHMENTS
                      }
                      onClick={dropzone.open}
                    >
                      <Paperclip className="size-3.5" />
                    </InputGroupButton>
                    <InputGroupButton
                      size="icon-sm"
                      variant="default"
                      aria-label={busy ? "Pause" : "Send"}
                      title={busy ? "Pause the AI" : "Send"}
                      className="ml-auto size-7 rounded-full"
                      disabled={
                        busy
                          ? cancelMutation.isPending || !session
                          : !input.trim() ||
                            sendMutation.isPending ||
                            !canSend ||
                            uploadsInFlight
                      }
                      onClick={busy ? pause : () => send()}
                    >
                      {busy ? (
                        cancelMutation.isPending ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Square className="size-3 fill-current" />
                        )
                      ) : sendMutation.isPending ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <ArrowUp className="size-3.5" />
                      )}
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                {/* Soft phrasing tip: edit-like wording (change / add / remove …
                  plus the page) lets content-pilot hand the AI the right file
                  up front — faster and cheaper. Any phrasing still works. */}
                <p className="text-muted-foreground mt-1.5 px-1 text-[11px] leading-snug">
                  Tip: say what to change and where — change, add, remove,
                  update… and the page name. Or click an element in the preview
                  to point the AI at it.
                </p>
              </div>
              </>
              )}
            </div>
          </>
        )}
      </div>
    </MessageScrollerProvider>
  );
}

const bootLabel = (status: string) =>
  status === "installing"
    ? "Preparing your site…"
    : status === "restarting"
      ? "Restarting the preview…"
      : status === "paused"
        ? "Waking your preview…"
        : "Starting your preview…";

/** Slim in-session banner — the transcript and composer stay usable below. */
function StatusBanner({ status }: { status: string }) {
  return (
    <div className="text-muted-foreground bg-status-warning-bg/40 flex shrink-0 items-center gap-2 border-b px-3 py-1.5 text-[12px]">
      <Loader2 className="size-3 animate-spin" />
      <span className="shimmer font-medium">{bootLabel(status)}</span>
      <span className="text-muted-foreground/60">
        You can type now — requests run as soon as it's up.
      </span>
    </div>
  );
}

function CapacityPane({
  message,
  retrying,
  onRetry,
}: {
  message: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="bg-status-warning-bg text-status-warning flex size-11 items-center justify-center rounded-xl">
        <Users className="size-5" />
      </div>
      <h3 className="text-[15px] font-semibold tracking-tight">
        Preview slots are full
      </h3>
      <p className="text-muted-foreground max-w-[250px] text-[13px] leading-relaxed">
        {message} Other site owners are editing live right now — a slot frees up
        as soon as one of them finishes.
      </p>
      <Button size="sm" disabled={retrying} onClick={onRetry}>
        {retrying ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <PaintbrushSparkle className="size-4" />
        )}
        Try again
      </Button>
    </div>
  );
}

/**
 * The plan's edit cap for today / this month is used up. Replaces the
 * composer until the window resets; the two ways on are the owner's own
 * Claude/ChatGPT over MCP (never counted) or a bigger plan.
 */
function LimitPane({
  info,
  upgradeTo,
}: {
  info: EditLimitInfo;
  upgradeTo: string | null;
}) {
  const fmt = (used: number, limit: number | null) => (limit === null ? `${used}` : `${used} / ${limit}`);
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3.5">
      <div className="flex items-start gap-3">
        <div className="bg-status-warning-bg text-status-warning flex size-9 shrink-0 items-center justify-center rounded-lg">
          <Gauge className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-[13px] font-semibold tracking-tight">
            {info.scope === "day" ? "You've reached today's edit limit" : "You've reached this month's edit limit"}
          </h3>
          <p className="text-muted-foreground mt-0.5 text-[12px] leading-relaxed">
            {fmt(info.used.day, info.limit.day)} today · {fmt(info.used.month, info.limit.month)} this month.{" "}
            {formatResetsIn(info.resetsAt)}.
          </p>
        </div>
      </div>
      <p className="text-muted-foreground text-[12px] leading-relaxed">
        Keep editing without limits with your own Claude or ChatGPT:{" "}
        <Link href="/mcp-servers" className="text-primary font-medium hover:underline">
          connect it on MCP Servers
        </Link>
        .
      </p>
      <div className="flex items-center gap-2">
        {upgradeTo ? (
          <Button size="sm" nativeButton={false} render={<Link href="/settings/plan" />}>
            Upgrade
          </Button>
        ) : (
          // RequestDialog renders its own <button> trigger, so the child is a styled span.
          <RequestDialog defaultSubject="Upgrade My Plan">
            <span className="border-input bg-background hover:bg-muted inline-flex h-8 items-center rounded-md border px-3 text-[12px] font-medium">
              Request more
            </span>
          </RequestDialog>
        )}
        <Button size="sm" variant="ghost" nativeButton={false} render={<Link href="/mcp-servers" />}>
          Connect your own AI
        </Button>
      </div>
    </div>
  );
}

/** Preview service unreachable, or boot ran past the timeout — retryable. */
function ErrorPane({
  message,
  retrying,
  onRetry,
}: {
  message: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <TriangleAlert className="text-destructive size-6" />
      <p className="text-muted-foreground max-w-[250px] text-[13px] leading-relaxed">
        {message}
      </p>
      <Button size="sm" variant="outline" disabled={retrying} onClick={onRetry}>
        {retrying ? <Loader2 className="size-4 animate-spin" /> : null}
        Try again
      </Button>
    </div>
  );
}

function BootPane({
  status,
  ended,
}: {
  status: string;
  /** The previous session just ended this way — a fresh one is booting. */
  ended?: SessionEndReason | null;
}) {
  const switched = ended && typeof ended === "object" ? ended.switched : null;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <Loader2 className="text-primary size-5 animate-spin" />
      <p className="text-muted-foreground text-[13px]">
        {ended === "published"
          ? "Published! Starting a fresh preview…"
          : ended === "closed"
            ? "Starting a fresh preview…"
            : switched
              ? `Switching to "${switched}"…`
              : bootLabel(status)}
      </p>
      <p className="text-muted-foreground/70 max-w-[230px] text-[12px] leading-relaxed">
        {switched
          ? "Your next edits will go to that branch."
          : ended
            ? "Your next edits will start from the site as it is now."
            : "First start can take a minute or two while the preview is built."}
      </p>
    </div>
  );
}

/** One user request + its live Claude activity / final status. */
function UserExchange({
  message,
  run,
  thumbSrc,
  sessionId,
  editToken,
}: {
  message: TranscriptMessage;
  run: MessageRun | undefined;
  thumbSrc: (id: string) => string;
  sessionId: string;
  editToken: string;
}) {
  const inFlight = message.status === "queued" || message.status === "running";
  const steps = run?.activities ?? [];
  // The turn's commit — what every step's diff button is drawn against. No
  // commit (failed / rejected / nothing changed) means nothing landed, so no
  // buttons.
  const commit = steps.find(
    (activity): activity is CommitActivity => activity.kind === "commit"
  );
  const sha = message.commitSha ?? run?.done?.commitSha ?? commit?.sha ?? null;
  const stepProps = { sha, files: commit?.files ?? [], sessionId, editToken };
  // Persistent progress state: keep a live indicator through long silent gaps
  // (e.g. the post-edit verify step, which streams no events for 15-20s) so the
  // run never *looks* finished while it's still working. Hidden only while the
  // assistant answer is actively streaming (the bubble itself shows motion).
  const streamingText = Boolean(run?.text && !run?.done);
  const showProgress = inFlight && !streamingText;
  // We only ever see tool_use (never tool_result), so "the latest tool step is
  // the one running" is the honest signal; thinking / queued / saving get their
  // own line instead.
  const lastStep = steps.at(-1);
  const lastStepRunning =
    showProgress &&
    message.status === "running" &&
    !run?.thinking &&
    !run?.done &&
    lastStep?.kind === "tool";
  const progressLabel =
    message.status === "queued"
      ? "Queued…"
      : run?.thinking
        ? "Thinking…"
        : run?.done
          ? "Saving changes…"
          : "Working…";
  return (
    <div className="flex flex-col gap-1.5">
      <Message align="end">
        <MessageContent>
          <Bubble align="end" className="max-w-[85%]">
            <BubbleContent className="text-[13px] [overflow-wrap:anywhere] whitespace-pre-wrap">
              <AttachmentThumbs
                attachments={message.attachments ?? []}
                srcFor={thumbSrc}
              />
              {linkify(message.content)}
            </BubbleContent>
          </Bubble>
          <MessageFooter className="px-1">
            <MessageMeta
              createdAt={message.createdAt}
              content={message.content}
            />
          </MessageFooter>
        </MessageContent>
      </Message>

      {/* Live activity while the run is in flight. */}
      {inFlight && (
        <Message>
          <MessageContent className="gap-2">
            {(steps.length > 0 || showProgress) && (
              <Trace>
                {steps.map((activity, index) => (
                  <StepRow
                    key={index}
                    activity={activity}
                    status={
                      lastStepRunning && index === steps.length - 1
                        ? "running"
                        : undefined
                    }
                    {...stepProps}
                  />
                ))}
                {/* Persistent progress line — survives long silent gaps
                    between steps so the run never looks done while it's
                    still working. */}
                {showProgress && !lastStepRunning && (
                  <TraceLine status="running" className="text-[12px]">
                    <TraceIcon>
                      <Spinner className="size-3" />
                    </TraceIcon>
                    <TraceTitle>{progressLabel}</TraceTitle>
                  </TraceLine>
                )}
              </Trace>
            )}
            {(run?.text || run?.done?.reply) && (
              <Bubble variant="muted" className="max-w-[85%]">
                <BubbleContent>
                  <ChatMarkdown
                    text={run.done?.reply || run.text}
                    streaming={!run.done}
                  />
                </BubbleContent>
              </Bubble>
            )}
          </MessageContent>
        </Message>
      )}

      {/* Terminal status row (transcript is authoritative once refetched). */}
      {message.status === "failed" && (
        <Trace>
          <TraceLine status="error" className="text-[12px]">
            <TraceIcon>
              <TriangleAlert className="size-3" />
            </TraceIcon>
            <TraceTitle className="whitespace-normal">
              {message.error ?? "This request failed."}
            </TraceTitle>
          </TraceLine>
        </Trace>
      )}

      {/* After the run finishes, the live steps collapse into an "N steps"
          trace so the whole history stays reviewable (files read/edited). */}
      {!inFlight && steps.length > 0 && (
        <Trace>
          <TraceCollapsible>
            <TraceCollapsibleTrigger>
              <TraceLine className="text-[12px]">
                <TraceIcon>
                  {commit ? (
                    <CircleCheck className="text-status-success size-3" />
                  ) : (
                    <Check className="size-3 opacity-60" />
                  )}
                </TraceIcon>
                <TraceTitle>
                  {steps.length} {steps.length === 1 ? "step" : "steps"}
                </TraceTitle>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent>
              <Trace className="gap-1">
                {steps.map((activity, index) => (
                  <StepRow
                    key={index}
                    activity={activity}
                    showSha
                    {...stepProps}
                  />
                ))}
              </Trace>
            </TraceCollapsibleContent>
          </TraceCollapsible>
        </Trace>
      )}
    </div>
  );
}

/**
 * One activity line. Edit/Write rows and the commit row get a diff button once
 * the turn has a commit: per file for edits, every changed file for the
 * commit (which also covers bulk replace_in_files steps).
 */
function StepRow({
  activity,
  sha,
  files,
  sessionId,
  editToken,
  showSha,
  status,
}: {
  activity: ToolActivity | CommitActivity;
  sha: string | null;
  files: string[];
  sessionId: string;
  editToken: string;
  showSha?: boolean;
  /** The step currently executing (spinner + shimmering title). */
  status?: "running";
}) {
  if (activity.kind === "commit") {
    return (
      <TraceLine className="text-[12px]">
        <TraceIcon>
          <CircleCheck className="text-status-success size-3" />
        </TraceIcon>
        <TraceTitle>
          Saved to preview
          {showSha ? ` (${activity.sha.slice(0, 7)})` : ""}
        </TraceTitle>
        <FileDiffButton
          sessionId={sessionId}
          editToken={editToken}
          to={activity.sha}
          files={activity.files.map((path) => ({ path }))}
          title="Changes in this step"
        />
      </TraceLine>
    );
  }
  const editable =
    (activity.name === "Edit" || activity.name === "Write") &&
    Boolean(activity.path && sha);
  return (
    <TraceLine status={status} className="text-[12px]">
      <TraceIcon>
        {status === "running" ? (
          <Spinner className="size-3" />
        ) : (
          <Check className="size-3 opacity-60" />
        )}
      </TraceIcon>
      <TraceTitle>{activity.label}</TraceTitle>
      {editable && sha && activity.path && (
        <FileDiffButton
          sessionId={sessionId}
          editToken={editToken}
          to={sha}
          files={[{ path: activity.path }]}
          title={activity.label}
        />
      )}
    </TraceLine>
  );
}

function SessionStatusPill({
  session,
}: {
  session: { status: string } | null;
}) {
  if (!session) return null;
  const ready = session.status === "ready";
  return (
    <span
      className={cn(
        "flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-medium",
        ready
          ? "bg-status-success-bg text-status-success"
          : "bg-status-warning-bg text-status-warning"
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          ready ? "bg-status-success" : "bg-status-warning animate-pulse"
        )}
      />
      {ready
        ? "Live preview"
        : session.status === "paused"
          ? "Waking"
          : "Starting"}
    </span>
  );
}
