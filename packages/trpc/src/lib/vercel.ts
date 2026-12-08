import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";
import { hubProject } from "@workspace/drizzle/schema";

// Vercel hosting for agency-hosted projects. Every upload gets a repo in
// GITHUB_BACKUP_ORG and a Vercel project linked to it (the Vercel GitHub
// integration has access to the org). After that the hub never calls Vercel
// on publish: a push to main is the deploy.
// VERCEL_TOKEN: team-scoped access token. VERCEL_TEAM_ID: team_… id.

const API = "https://api.vercel.com";

export const isVercelConfigured = () =>
  Boolean(process.env.VERCEL_TOKEN && process.env.VERCEL_TEAM_ID);

const config = () => {
  const token = process.env.VERCEL_TOKEN;
  const teamId = process.env.VERCEL_TEAM_ID;
  if (!token || !teamId) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Vercel hosting isn't set up yet." });
  }
  return { token, teamId };
};

class VercelError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null
  ) {
    super(message);
  }
}

async function vercel<T>(path: string, init?: RequestInit): Promise<T> {
  const { token, teamId } = config();
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${API}${path}${sep}teamId=${encodeURIComponent(teamId)}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => null)) as
    | (T & { error?: { code?: string; message?: string } })
    | null;
  if (!res.ok) {
    throw new VercelError(
      body?.error?.message ?? `Vercel: ${res.status} ${res.statusText}`,
      res.status,
      body?.error?.code ?? null
    );
  }
  return body as T;
}

type VercelProject = {
  id: string;
  name: string;
  link?: { type?: string; org?: string; repo?: string; repoId?: number } | null;
};

/** Pilot's framework detection → Vercel framework preset (null = plain static files). */
const FRAMEWORKS: Record<string, string | null> = { astro: "astro", vite: "vite", static: null };

/**
 * A Vercel project linked to `org/repo`, building only `main` (pilot pushes
 * preview/* session branches to the same repo; the ignore step skips them).
 * Idempotent: a project with this name already linked to the same repo is
 * adopted, so a retry after a crash never duplicates.
 */
export async function ensureVercelProject(input: {
  name: string;
  org: string;
  repo: string;
  framework: string | null;
}): Promise<VercelProject & { created: boolean }> {
  const fullName = `${input.org}/${input.repo}`;
  try {
    const project = await vercel<VercelProject>("/v11/projects", {
      method: "POST",
      body: JSON.stringify({
        name: input.name,
        framework: FRAMEWORKS[input.framework ?? "static"] ?? null,
        gitRepository: { type: "github", repo: fullName },
        commandForIgnoringBuildStep: '[ "$VERCEL_GIT_COMMIT_REF" != "main" ]',
      }),
    });
    return { ...project, created: true };
  } catch (error) {
    if (!(error instanceof VercelError) || error.status !== 409) throw toTrpc(error);
    const existing = await vercel<VercelProject>(`/v9/projects/${encodeURIComponent(input.name)}`).catch(
      () => null
    );
    const linked = existing?.link?.org && `${existing.link.org}/${existing.link.repo}`;
    if (existing && linked?.toLowerCase() === fullName.toLowerCase()) return { ...existing, created: false };
    throw new TRPCError({ code: "CONFLICT", message: `A Vercel project named ${input.name} already exists.` });
  }
}

/** Production deployment of the repo's `main` (first deploy; later ones come from pushes). */
export async function deployMain(project: VercelProject, repoId: number): Promise<void> {
  await vercel("/v13/deployments", {
    method: "POST",
    body: JSON.stringify({
      name: project.name,
      project: project.id,
      target: "production",
      gitSource: { type: "github", repoId, ref: "main" },
    }),
  }).catch((error) => {
    throw toTrpc(error);
  });
}

/** The project's default production URL (`https://<name>.vercel.app`), or null. */
export async function productionUrl(projectId: string): Promise<string | null> {
  const data = await vercel<{ domains?: { name: string }[] }>(
    `/v9/projects/${encodeURIComponent(projectId)}/domains`
  ).catch(() => null);
  const domain = data?.domains?.find((d) => d.name.endsWith(".vercel.app")) ?? data?.domains?.[0];
  return domain ? `https://${domain.name}` : null;
}

/** Project deleted in the hub: remove its Vercel project. Best effort. */
export async function deleteVercelProject(projectId: string): Promise<void> {
  if (!isVercelConfigured()) return;
  await vercel(`/v9/projects/${encodeURIComponent(projectId)}`, { method: "DELETE" }).catch((error) => {
    if (error instanceof VercelError && error.status === 404) return;
    console.error("[vercel] delete project failed", error);
  });
}

// ─── Hub "Vercel" pages: read the project, its deploys and domains ─────

type RawDeployment = {
  uid?: string;
  id?: string;
  url?: string | null;
  readyState?: string;
  state?: string;
  readySubstate?: string;
  target?: string | null;
  createdAt?: number;
  created?: number;
  buildingAt?: number;
  ready?: number;
  readyAt?: number;
  creator?: { username?: string; githubLogin?: string } | null;
  meta?: Record<string, string | undefined> | null;
  errorMessage?: string | null;
  projectId?: string;
};

export type VercelDeployment = {
  id: string;
  url: string | null;
  state: string;
  /** "PROMOTED" = production traffic is on it right now. */
  substate: string | null;
  target: "production" | "preview";
  createdAt: number;
  buildingAt: number | null;
  readyAt: number | null;
  author: string | null;
  branch: string | null;
  commitSha: string | null;
  commitMessage: string | null;
  error: string | null;
};

const toDeployment = (d: RawDeployment): VercelDeployment => ({
  id: d.uid ?? d.id ?? "",
  url: d.url ? `https://${d.url}` : null,
  state: d.readyState ?? d.state ?? "UNKNOWN",
  substate: d.readySubstate ?? null,
  target: d.target === "production" ? "production" : "preview",
  createdAt: d.createdAt ?? d.created ?? 0,
  buildingAt: d.buildingAt ?? null,
  readyAt: d.ready ?? d.readyAt ?? null,
  author: d.creator?.githubLogin ?? d.creator?.username ?? null,
  branch: d.meta?.githubCommitRef ?? null,
  commitSha: d.meta?.githubCommitSha ?? null,
  commitMessage: d.meta?.githubCommitMessage ?? null,
  error: d.errorMessage ?? null,
});

type RawProject = VercelProject & {
  framework?: string | null;
  nodeVersion?: string | null;
  rootDirectory?: string | null;
  buildCommand?: string | null;
  outputDirectory?: string | null;
  createdAt?: number;
  updatedAt?: number;
  link?: (VercelProject["link"] & { productionBranch?: string }) | null;
  latestDeployments?: RawDeployment[];
};

export type VercelProjectSummary = {
  id: string;
  name: string;
  framework: string | null;
  nodeVersion: string | null;
  rootDirectory: string | null;
  buildCommand: string | null;
  outputDirectory: string | null;
  repo: string | null;
  productionBranch: string | null;
  createdAt: number | null;
  updatedAt: number | null;
};

const toSummary = (p: RawProject): VercelProjectSummary => ({
  id: p.id,
  name: p.name,
  framework: p.framework ?? null,
  nodeVersion: p.nodeVersion ?? null,
  rootDirectory: p.rootDirectory ?? null,
  buildCommand: p.buildCommand ?? null,
  outputDirectory: p.outputDirectory ?? null,
  repo: p.link?.org && p.link.repo ? `${p.link.org}/${p.link.repo}` : null,
  productionBranch: p.link?.productionBranch ?? null,
  createdAt: p.createdAt ?? null,
  updatedAt: p.updatedAt ?? null,
});

const call = async <T>(fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (error) {
    throw toTrpc(error);
  }
};

/**
 * The team's Vercel project linked to this GitHub repo id, or null. When
 * several are linked, the one the hub created (`preferId`) wins.
 */
export async function findProjectByRepoId(
  repoId: number,
  preferId?: string | null
): Promise<VercelProjectSummary | null> {
  const data = await call(() =>
    vercel<{ projects?: RawProject[] } | RawProject[]>(`/v10/projects?repoId=${encodeURIComponent(String(repoId))}&limit=20`)
  );
  const projects = Array.isArray(data) ? data : (data.projects ?? []);
  const match = projects.find((p) => p.id === preferId) ?? projects[0];
  return match ? toSummary(match) : null;
}

/** One project by id; null when Vercel no longer has it. */
export async function getProject(id: string): Promise<VercelProjectSummary | null> {
  try {
    return toSummary(await vercel<RawProject>(`/v9/projects/${encodeURIComponent(id)}`));
  } catch (error) {
    if (error instanceof VercelError && error.status === 404) return null;
    throw toTrpc(error);
  }
}

/** Newest first. `until` = the previous page's `next` cursor; `since` = only deploys created after it (epoch ms). */
export async function listDeployments(
  projectId: string,
  opts: { limit?: number; until?: number | null; since?: number; target?: "production"; state?: "READY" } = {}
): Promise<{ deployments: VercelDeployment[]; next: number | null }> {
  const params = new URLSearchParams({ projectId, limit: String(opts.limit ?? 20) });
  if (opts.until) params.set("until", String(opts.until));
  if (opts.since) params.set("since", String(opts.since));
  if (opts.target) params.set("target", opts.target);
  if (opts.state) params.set("state", opts.state);
  const data = await call(() =>
    vercel<{ deployments?: RawDeployment[]; pagination?: { next?: number | null } }>(`/v7/deployments?${params}`)
  );
  return {
    deployments: (data.deployments ?? []).map(toDeployment),
    next: data.pagination?.next ?? null,
  };
}

function toTrpc(error: unknown) {
  if (error instanceof TRPCError) return error;
  const message = error instanceof Error ? error.message : "Vercel request failed.";
  return new TRPCError({ code: "BAD_GATEWAY", message: `Vercel: ${message}` });
}

/**
 * The Vercel project linked to a hub project's GitHub repo (found by repo id,
 * or the backup repo id, in the agency team), or null. Analytics reads its
 * deploys as change markers. The client never sends a Vercel id.
 */
export const linkedProject = async (projectId: string) => {
  if (!isVercelConfigured()) return null;
  const row = await db.query.hubProject.findFirst({
    where: eq(hubProject.id, projectId),
    columns: { repoId: true, backupRepoId: true, vercelProjectId: true },
  });
  // Uploads not yet moved to their org repo keep it in backupRepoId (the repo
  // the GitHub dialog shows); it's the one Vercel is linked to.
  const repoId = row?.repoId ?? row?.backupRepoId;
  if (repoId) {
    const project = await findProjectByRepoId(repoId, row?.vercelProjectId);
    if (project || !row?.backupRepoId || row.backupRepoId === repoId) return project;
    return findProjectByRepoId(row.backupRepoId, row.vercelProjectId);
  }
  if (row?.vercelProjectId) return getProject(row.vercelProjectId);
  return null;
};
