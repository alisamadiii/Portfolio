/** Shared CMS engine types (moved from apps/hub/types). */

import type { CollaboratorRole } from "@workspace/drizzle/schema";

export interface User {
  id: string;
  email: string;
  name: string;
  image?: string | null;
  emailVerified: boolean;
  role?: string | null;
  isAdmin?: boolean;
  accounts?: any[];
}

export interface Repo {
  id: number;
  owner: string;
  ownerId: number;
  repo: string;
  branches?: string[];
  defaultBranch?: string;
  isPrivate: boolean;
  /** The caller's collaborator role for this repo (admins = full-access). */
  myRole?: CollaboratorRole;
  /** Whether the caller is the project owner (connected GitHub for it). */
  isOwner?: boolean;
  /** Project source: 'upload' projects have no GitHub repo (no branch menu,
   * no github.com links). 'none' = business-only workspace, no website yet.
   * Absent = 'github'. */
  source?: "github" | "upload" | "none";
  /** The project's live website URL (custom domain, or the pilot-hosted
   * live-site URL for uploaded projects). */
  websiteUrl?: string | null;
}
