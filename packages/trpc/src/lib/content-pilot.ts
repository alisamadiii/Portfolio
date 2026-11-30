import { TRPCError } from "@trpc/server";

import type { Tier } from "./payment/tiers";

/**
 * Server-side client for the content-pilot AI editing service. Its session API
 * is server-to-server (x-api-key, no CORS), so the hub reads it here and exposes
 * it through tRPC — the api key never reaches the browser.
 */

const config = () => {
  const url = process.env.CONTENT_PILOT_URL;
  const apiKey = process.env.CONTENT_PILOT_API_KEY;
  if (!url || !apiKey) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "AI editing is not configured on this server.",
    });
  }
  return { url: url.replace(/\/+$/, ""), apiKey };
};

// ---------------------------------------------------------------------------
// Live-preview AI sessions
// ---------------------------------------------------------------------------

export type PreviewSession = {
  id: string;
  projectId: string;
  /** Workspace source: 'upload' = local-only (no GitHub). */
  source?: "github" | "upload";
  owner: string;
  repo: string;
  status:
    | "starting"
    | "installing"
    | "ready"
    | "restarting"
    | "paused"
    | "failed"
    | "closed"
    | "published"
    | "expired";
  branch: string;
  previewUrl: string;
  error: string | null;
  /** AI provider bound at session creation (single-session lookups). */
  provider?: "gemini" | "claude";
  createdAt: string;
};

async function pilotFetch(path: string, init?: RequestInit): Promise<Response> {
  const { url, apiKey } = config();
  let res: Response;
  try {
    res = await fetch(`${url}${path}`, {
      ...init,
      headers: {
        "x-api-key": apiKey,
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch (error) {
    // The detail can name the internal host: log it, don't send it.
    console.error("[content-pilot] unreachable", error);
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "The site builder is unreachable. Try again in a minute.",
    });
  }
  return res;
}

async function pilotError(res: Response): Promise<never> {
  const body = (await res.json().catch(() => null)) as {
    error?: string;
  } | null;
  // 409/422/429/502 carry client-facing messages (capacity, busy repo,
  // unsupported framework, GitHub down). Pass them on.
  throw new TRPCError({
    code:
      res.status === 409
        ? "CONFLICT"
        : res.status === 422
          ? "BAD_REQUEST"
          : res.status === 429
            ? "TOO_MANY_REQUESTS"
            : res.status === 502
              ? "BAD_GATEWAY"
              : "INTERNAL_SERVER_ERROR",
    message: body?.error ?? `content-pilot ${res.status}`,
  });
}

/**
 * Starts (or joins) the repo's live-preview session. `branch` runs it ON a
 * named branch (commits persist there); omitted = ephemeral `preview/<id>`
 * off the default branch. content-pilot answers 409 `branch_mismatch` when the
 * repo's live session is on another branch (the caller closes it first).
 */
export async function createPreviewSession(
  projectId: string,
  requestedBy?: string,
  branch?: string,
  // owner/repo: required by content-pilot for every session (GitHub ops are
  // keyed by slug; the workspace is keyed by projectId).
  slug?: { owner: string; repo: string },
  // Commit identity for the session's pushes (the project owner's GitHub
  // noreply identity, derived from the App installation). Omitted → the
  // pilot's bot identity.
  commitAuthor?: { name: string; email: string } | null,
  // 'upload' = local-only workspace imported via /api/v1/imports: content-pilot
  // skips the GitHub clone/push machinery entirely. Omitted = 'github'.
  source?: "github" | "upload"
): Promise<PreviewSession> {
  const res = await pilotFetch(`/api/v1/sessions`, {
    method: "POST",
    body: JSON.stringify({
      projectId,
      requestedBy,
      branch,
      owner: slug?.owner,
      repo: slug?.repo,
      commitAuthorName: commitAuthor?.name,
      commitAuthorEmail: commitAuthor?.email,
      source,
    }),
  });
  if (!res.ok) await pilotError(res);
  return (await res.json()) as PreviewSession;
}

// ---------------------------------------------------------------------------
// Uploaded (no-GitHub) project workspaces
// ---------------------------------------------------------------------------

export type PilotProjectStatus = {
  /** Workspace on disk (uploads always; GitHub after the first session). */
  exists: boolean;
  framework: string | null;
  /** Upload projects: the private GitHub org mirror of main; null until the first push. */
  backup?: {
    repo: string;
    url: string;
    sha: string | null;
    error: string | null;
  } | null;
};

/** A project's pilot workspace state. */
export async function getImport(
  projectId: string
): Promise<PilotProjectStatus> {
  const res = await pilotFetch(`/api/v1/imports/${projectId}`);
  if (!res.ok) await pilotError(res);
  return (await res.json()) as PilotProjectStatus;
}

/** Upload projects: pilot force-pushes main to this backup-org repo (queued). */
export async function pushBackup(
  projectId: string,
  repo: string
): Promise<void> {
  const res = await pilotFetch(`/api/v1/imports/${projectId}/backup`, {
    method: "POST",
    body: JSON.stringify({ repo }),
  });
  if (!res.ok) await pilotError(res);
}

/**
 * Upload projects: make the workspace main the backup repo's latest commit
 * ("GitHub" dialog, Pull latest commit). `sha` is the head the user saw;
 * CONFLICT when GitHub moved on, BAD_REQUEST when the commit's framework is
 * unsupported. The workspace is untouched on any error.
 */
export async function pullBackup(
  projectId: string,
  repo: string,
  sha?: string
): Promise<{ sha: string; message: string; framework: string }> {
  const res = await pilotFetch(`/api/v1/imports/${projectId}/pull`, {
    method: "POST",
    body: JSON.stringify({ repo, sha }),
  });
  if (!res.ok) await pilotError(res);
  return (await res.json()) as {
    sha: string;
    message: string;
    framework: string;
  };
}

/**
 * Removes an uploaded project's workspace. Hard gate in project.delete.
 * Throws CONFLICT while a preview session is live.
 */
export async function deleteImport(projectId: string): Promise<void> {
  const res = await pilotFetch(`/api/v1/imports/${projectId}`, {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 404) await pilotError(res);
}

/** Every live session across all repos (dashboard "active sessions" list). */
export async function listLivePreviewSessions(): Promise<PreviewSession[]> {
  const res = await pilotFetch(`/api/v1/sessions`);
  if (!res.ok) await pilotError(res);
  const data = (await res.json()) as { sessions?: PreviewSession[] };
  return data.sessions ?? [];
}

/** The repo's active session, or null. */
export async function getPreviewSession(
  projectId: string
): Promise<PreviewSession | null> {
  const res = await pilotFetch(`/api/v1/sessions?projectId=${projectId}`);
  if (!res.ok) await pilotError(res);
  const data = (await res.json()) as { session: PreviewSession | null };
  return data.session;
}

/**
 * Squashes the session branch into the repo's default branch as ONE commit
 * authored by the project owner, pushed by content-pilot (GitHub projects).
 * Returns the new commit sha (null when the branch added nothing). Throws CONFLICT when
 * production moved and the squash can't apply cleanly — the session and its
 * branch stay intact.
 */
export async function publishPreviewSession(
  sessionId: string,
  options: { backupRepo?: string | null } = {}
): Promise<{ sha: string | null; changed: boolean }> {
  const res = await pilotFetch(`/api/v1/sessions/${sessionId}`, {
    method: "POST",
    // Upload projects: pilot pushes the new main to this backup-org repo.
    body: JSON.stringify({
      action: "publish",
      ...(options.backupRepo && { backupRepo: options.backupRepo }),
    }),
  });
  if (res.status === 409) {
    const body = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new TRPCError({
      code: "CONFLICT",
      message:
        body?.error === "merge_conflict"
          ? "The live site changed while you were editing, so these edits can't be published automatically. Your changes are saved — please contact your developer to finish publishing them."
          : (body?.error ?? "The session is busy. Try again in a moment."),
    });
  }
  if (!res.ok) await pilotError(res);
  return (await res.json()) as { sha: string | null; changed: boolean };
}

/** Marks a session terminal; the supervisor tears the dev server down. */
export async function closePreviewSession(
  sessionId: string,
  reason: "discard" | "published"
): Promise<void> {
  const res = await pilotFetch(`/api/v1/sessions/${sessionId}`, {
    method: "POST",
    body: JSON.stringify({ action: "close", reason }),
  });
  if (!res.ok && res.status !== 404) await pilotError(res);
}

/**
 * Discards a session's changes: the supervisor resets preview/<id> back to
 * production main and clears the AI context + transcript, keeping the session
 * live. The dev server stays up and HMRs the reverted files.
 */
export async function resetPreviewSession(sessionId: string): Promise<void> {
  const res = await pilotFetch(`/api/v1/sessions/${sessionId}`, {
    method: "POST",
    body: JSON.stringify({ action: "reset" }),
  });
  if (!res.ok && res.status !== 404) await pilotError(res);
}

/**
 * Restarts a session from scratch: stops the AI run, discards the session's
 * unpublished changes + transcript (like reset) and restarts the dev server.
 */
export async function restartPreviewSession(sessionId: string): Promise<void> {
  const res = await pilotFetch(`/api/v1/sessions/${sessionId}`, {
    method: "POST",
    body: JSON.stringify({ action: "restart" }),
  });
  if (!res.ok && res.status !== 404) await pilotError(res);
}

/** Pauses a session's in-flight AI run; the supervisor aborts + reverts it. */
export async function cancelPreviewMessage(sessionId: string): Promise<void> {
  const res = await pilotFetch(`/api/v1/sessions/${sessionId}`, {
    method: "POST",
    body: JSON.stringify({ action: "cancel" }),
  });
  if (!res.ok && res.status !== 404) await pilotError(res);
}

// ---------------------------------------------------------------------------
// Preview env variables (the repo's .env.example, values stored by the pilot)
// ---------------------------------------------------------------------------

export type PreviewEnvVariable = {
  key: string;
  description: string;
  example: string;
  /** Saved value, or '' when unset. */
  value: string;
};

/** The session repo's `.env.example` keys with their saved values. */
export async function getPreviewEnv(
  sessionId: string
): Promise<PreviewEnvVariable[]> {
  const res = await pilotFetch(`/api/v1/sessions/${sessionId}/env`);
  if (!res.ok) await pilotError(res);
  const data = (await res.json()) as { variables?: PreviewEnvVariable[] };
  return data.variables ?? [];
}

/**
 * Saves env values ('' removes a key). The pilot restarts the preview's dev
 * server with them, keeping the session's changes and chat.
 */
export async function savePreviewEnv(
  sessionId: string,
  values: Record<string, string>
): Promise<void> {
  const res = await pilotFetch(`/api/v1/sessions/${sessionId}/env`, {
    method: "PUT",
    body: JSON.stringify({ values }),
  });
  // 400 carries a plain message about the bad input.
  if (res.status === 400) {
    const body = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: body?.error ?? "Those values couldn't be saved.",
    });
  }
  if (!res.ok) await pilotError(res);
}

// ---------------------------------------------------------------------------
// Netlify deploys (upload projects)
// ---------------------------------------------------------------------------

export type NetlifyDeployJob = {
  id: number;
  projectId: string;
  sha: string;
  siteId: string;
  status: "queued" | "building" | "uploading" | "ready" | "error" | "skipped";
  error: string | null;
  netlifyDeployId: string | null;
  createdAt: string;
  finishedAt: string | null;
};

/**
 * Queues a build + zip deploy of the workspace's default branch to a Netlify
 * site. Returns at once (202); the pilot builds in the background. The token
 * is only held in the pilot's memory for the running job, never stored.
 */
export async function deployToNetlify(params: {
  projectId: string;
  siteId: string;
  token: string;
}): Promise<NetlifyDeployJob> {
  const res = await pilotFetch(`/api/v1/deploys`, {
    method: "POST",
    body: JSON.stringify(params),
  });
  if (!res.ok) await pilotError(res);
  const data = (await res.json()) as { deploy: NetlifyDeployJob };
  return data.deploy;
}

/** The project's latest build + deploy job, or null when it never deployed. */
export async function latestNetlifyDeploy(
  projectId: string
): Promise<NetlifyDeployJob | null> {
  const res = await pilotFetch(`/api/v1/deploys/${projectId}`);
  if (res.status === 404) return null;
  if (!res.ok) await pilotError(res);
  const data = (await res.json()) as { deploy: NetlifyDeployJob | null };
  return data.deploy;
}

// ---------------------------------------------------------------------------
// Workspace tiers (Free / Basic / Pro), stored and enforced by content-pilot
// ---------------------------------------------------------------------------

/** One workspace's tier. Unset reads as free on the pilot side. */
export async function getProjectTier(projectId: string): Promise<Tier> {
  const res = await pilotFetch(
    `/api/v1/projects/${encodeURIComponent(projectId)}/tier`
  );
  if (!res.ok) await pilotError(res);
  const body = (await res.json()) as { tier: Tier };
  return body.tier;
}

/** Tiers for many workspaces in one call (max 200 per request). */
export async function getProjectTiers(
  projectIds: string[]
): Promise<Record<string, Tier>> {
  const ids = [...new Set(projectIds)];
  const tiers: Record<string, Tier> = {};
  for (let i = 0; i < ids.length; i += 200) {
    const res = await pilotFetch("/api/v1/projects/tiers", {
      method: "POST",
      body: JSON.stringify({ projectIds: ids.slice(i, i + 200) }),
    });
    if (!res.ok) await pilotError(res);
    const body = (await res.json()) as { tiers: Record<string, Tier> };
    Object.assign(tiers, body.tiers);
  }
  return tiers;
}

/** Admin switch today; the Stripe webhook will call this later. */
export async function setProjectTier(
  projectId: string,
  tier: Tier
): Promise<Tier> {
  const res = await pilotFetch(
    `/api/v1/projects/${encodeURIComponent(projectId)}/tier`,
    { method: "PUT", body: JSON.stringify({ tier }) }
  );
  if (!res.ok) await pilotError(res);
  const body = (await res.json()) as { tier: Tier };
  return body.tier;
}

// ---------------------------------------------------------------------------
// MCP connections (Claude, ChatGPT, …), stored and enforced by content-pilot
// ---------------------------------------------------------------------------

export type McpGrant = {
  id: number;
  clientId: string;
  clientName: string;
  /** null = every website the user can edit. */
  allowedProjectIds: string[] | null;
  createdAt: string;
  lastUsedAt: string | null;
};

const grantNotFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "That connection no longer exists." });

/** The user's live MCP connections, newest first. */
export async function listMcpGrants(sub: string): Promise<McpGrant[]> {
  const res = await pilotFetch(`/api/v1/mcp/grants?sub=${encodeURIComponent(sub)}`);
  if (!res.ok) await pilotError(res);
  const body = (await res.json()) as { grants: McpGrant[] };
  return body.grants;
}

/** Narrows (or widens) the websites one connection can edit. Applies on its next call. */
export async function setMcpGrantProjects(
  sub: string,
  grantId: number,
  allowedProjectIds: string[] | null
): Promise<void> {
  const res = await pilotFetch(`/api/v1/mcp/grants/${grantId}`, {
    method: "PATCH",
    body: JSON.stringify({ sub, allowedProjectIds }),
  });
  if (res.status === 404) throw grantNotFound();
  if (!res.ok) await pilotError(res);
}

/** Revokes the connection and every token it holds. */
export async function revokeMcpGrant(sub: string, grantId: number): Promise<void> {
  const res = await pilotFetch(
    `/api/v1/mcp/grants/${grantId}?sub=${encodeURIComponent(sub)}`,
    { method: "DELETE" }
  );
  if (res.status === 404) throw grantNotFound();
  if (!res.ok) await pilotError(res);
}
