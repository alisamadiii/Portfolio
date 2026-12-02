import { TRPCError } from "@trpc/server";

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

function toTrpc(error: unknown) {
  if (error instanceof TRPCError) return error;
  const message = error instanceof Error ? error.message : "Vercel request failed.";
  return new TRPCError({ code: "BAD_GATEWAY", message: `Vercel: ${message}` });
}
