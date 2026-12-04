"use client";

import { GitBranch, Plus } from "lucide-react";

import { ButtonLink } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { IconTile } from "@/components/ds/ui/misc";

/** Shown instead of project pages until the account has a workspace. */
export function WelcomeCard() {
  return (
    <Card className="flex gap-4 border-coral p-6 shadow-[0_0_0_3px_var(--color-coral-soft)]">
      <IconTile size={48}>
        <Plus className="size-5" strokeWidth={1.8} />
      </IconTile>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">Create your first workspace</h2>
          <p className="max-w-[560px] text-sm leading-relaxed text-dim">
            For a business, a brand or your own portfolio. Add your details, then bring your
            website from GitHub or upload it. Your workspace gets its own Home and apps right here.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/create" variant="primary" icon={<Plus className="size-4" />}>
            New workspace
          </ButtonLink>
          <ButtonLink href="/integrations" icon={<GitBranch className="size-4" />}>
            GitHub access
          </ButtonLink>
        </div>
      </div>
    </Card>
  );
}
