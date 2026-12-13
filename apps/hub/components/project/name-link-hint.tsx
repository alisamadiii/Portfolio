"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@workspace/trpc/client";
import { NAME_TAKEN_MESSAGE, projectSlug } from "@workspace/trpc/lib/project-slug-shared";

/**
 * Is this business name free? Names are unique (their URL form is the
 * project's slug), so the field checks while the person types, 400 ms after
 * the last key. `projectId` = the project being renamed.
 */
export function useNameCheck(name: string, projectId?: string) {
  const trpc = useTRPC();
  const trimmed = name.trim();
  const [settled, setSettled] = useState(trimmed);
  useEffect(() => {
    const t = setTimeout(() => setSettled(trimmed), 400);
    return () => clearTimeout(t);
  }, [trimmed]);
  const slug = projectSlug(trimmed);
  const check = useQuery(
    trpc.workspace.nameAvailable.queryOptions({ name: settled, projectId }, { enabled: !!projectSlug(settled), staleTime: 30_000 })
  );
  const current = settled === trimmed && !!slug;
  return { slug, taken: current && check.data?.free === false, checking: !!slug && (!current || check.isPending) };
}

/** Under the name field: where the rewards page will live, or that the name is taken. */
export function NameLinkHint({ check }: { check: ReturnType<typeof useNameCheck> }) {
  if (!check.slug) return null;
  if (check.taken) {
    return (
      <p role="alert" className="mt-1.5 text-[13px] text-danger">
        {NAME_TAKEN_MESSAGE}
      </p>
    );
  }
  return (
    <p className="mt-1.5 text-[13px] text-dim">
      Your rewards link: <span className="break-all text-ink">app.alisamadii.com/{check.slug}</span>
    </p>
  );
}
