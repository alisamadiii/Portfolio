import "server-only";

// ─── GitHub commits on the default branch ───────────────────────
// Analytics change markers: what landed on the live branch and when. Raw
// fetch with the project's installation token, same as github-backup.ts.

export const repoPath = (owner: string, repo: string) =>
  `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

export type BranchCommit = {
  sha: string;
  /** Epoch ms the commit landed (committer date: the push for hub and CLI work). */
  at: number;
  message: string;
  url: string;
};

type RawCommit = {
  sha?: string;
  html_url?: string;
  parents?: unknown[];
  commit?: { message?: string; committer?: { date?: string }; author?: { date?: string } };
};

/**
 * Commits on the default branch between two instants, newest first. Merge
 * commits are skipped: their changes already show as the merged commits.
 * Up to 500 (5 pages); a busy repo over a long window just stops there.
 */
export async function listBranchCommits(
  token: string,
  /** "/repos/{owner}/{repo}" or "/repositories/{id}" (agency-org repos are kept by id). */
  repoPath: string,
  window: { since: number; until: number }
): Promise<BranchCommit[]> {
  const out: BranchCommit[] = [];
  const params = new URLSearchParams({
    since: new Date(window.since).toISOString(),
    until: new Date(window.until).toISOString(),
    per_page: "100",
  });
  for (let page = 1; page <= 5; page++) {
    params.set("page", String(page));
    const res = await fetch(
      `https://api.github.com${repoPath}/commits?${params}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      }
    );
    // 409 = empty repository: no commits, not an error.
    if (res.status === 409) break;
    if (!res.ok) throw new Error(`GitHub commits ${res.status}`);
    const rows = (await res.json()) as RawCommit[];
    for (const row of rows) {
      if (!row.sha || (row.parents?.length ?? 0) > 1) continue;
      const at = Date.parse(row.commit?.committer?.date ?? row.commit?.author?.date ?? "");
      if (Number.isNaN(at)) continue;
      out.push({ sha: row.sha, at, message: row.commit?.message ?? "", url: row.html_url ?? "" });
    }
    if (rows.length < 100) break;
  }
  return out;
}
