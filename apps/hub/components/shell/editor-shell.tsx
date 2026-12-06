"use client";

import { useEffect, useMemo, useState } from "react";

import { Button } from "@workspace/ui/components/button";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@workspace/ui/components/resizable";
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from "@workspace/ui/components/sheet";
import { cn } from "@workspace/ui/lib/utils";

import { roleAtLeast } from "@/lib/authz-shared";
import {
  COMPACT_EDITOR_QUERY,
  useMediaQuery,
} from "@/hooks/use-media-query";
import { useRepo } from "@/hooks/use-repo";
import { useVisualViewportHeight } from "@/hooks/use-visual-viewport-height";

import {
  CanvasEditorProvider,
  useCanvasEditor,
} from "@/components/canvas/canvas-editor-context";
import { CanvasLoading } from "@/components/canvas/canvas-loading";
import { CanvasPanelHeader } from "@/components/canvas/canvas-panel-header";
import { type CanvasDevice } from "@/components/canvas/canvas-toolbar";
import { PageFrame } from "@/components/canvas/page-frame";
import { SessionChatPanel } from "@/components/canvas/session-chat-panel";
import { Frame, Globe } from "@/components/icon";
import { DocsPanel } from "@/components/shell/docs-panel";
import { EnvDialog } from "@/components/shell/env-dialog";
import { ProjectSettingsDialog } from "@/components/shell/project-settings-dialog";
import { ShellHeader } from "@/components/shell/shell-header";

/**
 * v0-style single-page editor shell: full-width header, a permanent AI chat
 * panel on the left and the canvas on the right, split by a resizable handle.
 * The canvas only ever shows the live preview session. Site settings are
 * routed pages under the project (Domain / Speed / Billing), not an overlay.
 * All editing state lives in CanvasEditorProvider.
 */
export function EditorShell() {
  return (
    <CanvasEditorProvider>
      <ShellBody />
    </CanvasEditorProvider>
  );
}

function ShellBody() {
  const {
    pages,
    entryPages,
    selectedPath,
    pagesError,
    needsDomain,
    session,
    projectId,
    pickedElement,
  } = useCanvasEditor();
  const { myRole } = useRepo();
  // view-only collaborators get the guide instead of the AI chat panel.
  const canEdit = roleAtLeast(myRole ?? "full-access", "content-editor");
  const [docsOpen, setDocsOpen] = useState(false);
  const [projectSettingsOpen, setProjectSettingsOpen] = useState(false);
  const [envOpen, setEnvOpen] = useState(false);
  const [device, setDevice] = useState<CanvasDevice>("desktop");
  const [reloadNonce, setReloadNonce] = useState(0);
  // Splitter drag: a transparent shield keeps the iframe from swallowing
  // pointer events mid-drag.
  const [dragging, setDragging] = useState(false);

  // Phones and tablets (< lg): no split. Chat and the preview are two
  // full-screen tabs; both stay mounted (the iframe keeps its state, the
  // chat keeps its scroll).
  const isMobile = useMediaQuery(COMPACT_EDITOR_QUERY);
  const [tab, setTab] = useState<"chat" | "preview">("chat");
  const [previewDirty, setPreviewDirty] = useState(false);
  const viewportHeight = useVisualViewportHeight(isMobile);
  // Tapping an element in the preview jumps back to the chat with it attached.
  useEffect(() => {
    if (pickedElement) setTab("chat");
  }, [pickedElement]);
  useEffect(() => {
    if (tab === "preview") setPreviewDirty(false);
  }, [tab]);

  const selectedPage =
    pages.find((page) => page.path === selectedPath) ??
    // Sitemap-discovered dynamic pages render in the iframe like any page.
    entryPages.find((page) => page.path === selectedPath) ??
    null;

  // The canvas is preview-only now: the iframe mounts once the session serves.
  const sessionReady = session?.status === "ready";

  // Framework-agnostic fallback: a repo with no CMS manifest (`_site.json`) and
  // no deployed sitemap has an empty page tree, so nothing is selectable. Once
  // the preview is serving, load its root `/` so ANY project (vanilla Vite,
  // Next, etc.) renders instead of hanging on the loader forever.
  const rootFallback = useMemo(() => {
    if (!session?.previewUrl) return null;
    try {
      return {
        path: "/",
        url: new URL("/", session.previewUrl).toString(),
        title: "Home",
        kind: "page" as const,
        parentPath: null,
      };
    } catch {
      return null;
    }
  }, [session?.previewUrl]);

  // When nothing in the tree is selected (no manifest pages to auto-select
  // from), show the preview root so the canvas renders instead of hanging.
  // Picking a page from the tree sets selectedPath and this yields to it.
  const effectivePage = selectedPage ?? (sessionReady ? rootFallback : null);

  const frameUrl = useMemo(() => {
    if (!effectivePage?.url) return null;
    try {
      const parsed = new URL(effectivePage.url);
      return { host: parsed.host, path: parsed.pathname };
    } catch {
      return null;
    }
  }, [effectivePage?.url]);

  const showFrame = Boolean(
    sessionReady &&
    effectivePage &&
    effectivePage.kind !== "collection" &&
    !pagesError
  );

  // "Preview ↗" opens the AI session's dev server on the current page in its
  // own tab — only meaningful once the session is serving.
  const previewTabUrl = useMemo(() => {
    if (session?.status !== "ready") return null;
    try {
      return new URL(frameUrl?.path ?? "/", session.previewUrl).toString();
    } catch {
      return session.previewUrl;
    }
  }, [session?.status, session?.previewUrl, frameUrl?.path]);

  const canvasBody = (
    <div className="relative min-h-0 flex-1">
      <div className="flex h-full min-h-0 flex-col">
        {/* Canvas is preview-only: once the session's dev server is
            serving, show it — even without a live-site domain (the
            domain only drives the manifest page tree + publish). */}
        {showFrame && effectivePage ? (
          <PageFrame
            page={effectivePage}
            device={device}
            reloadNonce={reloadNonce}
          />
        ) : needsDomain ? (
          <div className="bg-shell flex min-h-0 flex-1 items-center justify-center p-6">
            <div className="bg-background w-full max-w-md rounded-2xl border p-7 text-center shadow-sm">
              <div className="bg-primary/10 text-primary mx-auto flex size-11 items-center justify-center rounded-xl">
                <Globe className="size-5" />
              </div>
              <h2 className="mt-4 text-[19px] font-semibold tracking-tight">
                Add your website URL
              </h2>
              <p className="text-muted-foreground mx-auto mt-1.5 max-w-sm text-[14px] leading-relaxed">
                The canvas previews your live site. Add the project&apos;s domain so
                we know where it lives.
              </p>
              <Button
                className="mt-5"
                onClick={() => setProjectSettingsOpen(true)}
              >
                Add website URL
              </Button>
            </div>
          </div>
        ) : pagesError ? (
          <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-2 text-sm">
            <Frame className="size-6" />
            {pagesError.message}
          </div>
        ) : (
          <CanvasLoading status={session?.status ?? null} />
        )}
      </div>

      {dragging && <div className="absolute inset-0 z-20" />}
    </div>
  );

  return (
    <div
      className="bg-background flex h-full w-full flex-col overflow-hidden"
      style={
        isMobile && viewportHeight ? { height: viewportHeight } : undefined
      }
    >
      <ShellHeader
        compact={isMobile}
        onToggleDocs={() => setDocsOpen((open) => !open)}
        onOpenProjectSettings={() => setProjectSettingsOpen(true)}
        onOpenEnv={() => setEnvOpen(true)}
      />

      {isMobile ? (
        <>
          <MobileTabs
            value={tab}
            onChange={setTab}
            previewDirty={previewDirty}
          />
          <div className="relative min-h-0 flex-1">
            <section
              aria-label="Chat"
              className={cn(
                "bg-background absolute inset-0 flex flex-col",
                tab !== "chat" && "pointer-events-none invisible"
              )}
            >
              {canEdit ? (
                <SessionChatPanel
                  onTurnEnd={() => {
                    if (tab === "chat") setPreviewDirty(true);
                  }}
                />
              ) : (
                <DocsPanel />
              )}
            </section>
            <section
              aria-label="Preview"
              className={cn(
                "absolute inset-0 flex flex-col",
                tab !== "preview" && "pointer-events-none invisible"
              )}
            >
              <CanvasPanelHeader
                compact
                device={device}
                onDeviceChange={setDevice}
                url={frameUrl}
                onReload={() => setReloadNonce((nonce) => nonce + 1)}
                previewUrl={previewTabUrl}
              />
              {canvasBody}
            </section>
          </div>
        </>
      ) : (
        <div className="min-h-0 flex-1">
          <ResizablePanelGroup
            direction="horizontal"
            autoSaveId="hub-canvas-shell"
          >
            {/* Left: the AI chat is the primary editing surface — always open.
                View-only collaborators get the guide instead. */}
            <ResizablePanel
              id="chat"
              order={1}
              defaultSize={26}
              minSize={18}
              maxSize={42}
            >
              <div className="bg-background h-full">
                {canEdit ? <SessionChatPanel /> : <DocsPanel />}
              </div>
            </ResizablePanel>
            <ResizableHandle onDragging={setDragging} />

            {/* Right: canvas panel */}
            <ResizablePanel id="canvas" order={2} defaultSize={74} minSize={50}>
              <div className="flex h-full flex-col">
                <CanvasPanelHeader
                  device={device}
                  onDeviceChange={setDevice}
                  url={frameUrl}
                  onReload={() => setReloadNonce((nonce) => nonce + 1)}
                  previewUrl={previewTabUrl}
                />
                {canvasBody}
              </div>
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>
      )}

      <ProjectSettingsDialog
        projectId={projectId}
        open={projectSettingsOpen}
        onOpenChange={setProjectSettingsOpen}
      />
      <EnvDialog
        projectId={projectId}
        open={envOpen}
        onOpenChange={setEnvOpen}
      />

      {/* Client guide — opened from the header's info button. */}
      <Sheet open={docsOpen} onOpenChange={setDocsOpen}>
        <SheetContent side="right" className="w-80 gap-0 p-0 sm:max-w-80">
          <SheetTitle className="sr-only">Guide</SheetTitle>
          <DocsPanel />
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** Phone-only switch between the chat and the live preview. */
function MobileTabs({
  value,
  onChange,
  previewDirty,
}: {
  value: "chat" | "preview";
  onChange: (tab: "chat" | "preview") => void;
  /** A turn finished while the chat was showing: the preview has new changes. */
  previewDirty: boolean;
}) {
  const tabs: Array<{ id: "chat" | "preview"; label: string }> = [
    { id: "chat", label: "Chat" },
    { id: "preview", label: "Preview" },
  ];
  return (
    <div className="bg-background shrink-0 border-b px-2.5 py-1.5">
      <div
        role="tablist"
        aria-label="Editor view"
        className="bg-muted grid grid-cols-2 gap-1 rounded-lg p-[3px]"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={value === tab.id}
            onClick={() => onChange(tab.id)}
            className={cn(
              "relative flex h-8 items-center justify-center gap-1.5 rounded-md text-[13px] font-medium transition-colors",
              value === tab.id
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground"
            )}
          >
            {tab.label}
            {tab.id === "preview" && previewDirty && (
              <span
                aria-label="New changes"
                className="bg-primary size-1.5 rounded-full"
              />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
