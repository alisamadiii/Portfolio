"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, MapPin, RefreshCw, Reply, ShieldCheck, Star } from "lucide-react";
import { parseAsInteger, useQueryState } from "nuqs";
import { toast } from "sonner";

import { authClient } from "@workspace/auth/auth-client";
import { pickLocation } from "@workspace/trpc/lib/reviews-ai-shared";
import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { RequestDialog } from "@workspace/ui/custom/request-dialog";
import { cn } from "@workspace/ui/lib/utils";

import { Button, ButtonLink } from "@/components/ds/ui/button";
import { useProjectId } from "@/hooks/use-repo";
import { connectErrorURL } from "@/lib/connect-errors";
import { docsUrl } from "@/lib/docs-links";
import { handleCmsError } from "@/lib/trpc-errors";

import { PinTile, useInvalidateGoogle, type GoogleData } from "./shared";

const GBP_SCOPE = "https://www.googleapis.com/auth/business.manage";

type Location = RouterOutputs["google"]["locations"]["locations"][number];

const PERKS = [
  { icon: Star, title: "Show your best reviews on your website", text: "5-star reviews with written text appear on your site automatically." },
  { icon: Reply, title: "Reply to every review", text: "The AI writes replies in your voice. Good reviews can be answered on their own." },
  { icon: RefreshCw, title: "Stay up to date", text: "New reviews come in every morning, no copy-paste." },
];

const signIn = async () => {
  // Back here on step 2 once Google says yes.
  const callback = new URL(window.location.href);
  callback.searchParams.set("step", "2");
  const { error } = await authClient.linkSocial({
    provider: "google",
    scopes: [GBP_SCOPE],
    callbackURL: callback.toString(),
    errorCallbackURL: connectErrorURL("Google Business Profile"),
  });
  if (error) toast.error(error.message ?? "Could not start Google sign-in");
};

/**
 * Connect: step 1 sign in with Google, step 2 pick the business for this
 * website (never auto-connects), step 3 done. Also "Change business".
 */
export function ConnectFlow({ data, change }: { data: GoogleData; change?: boolean }) {
  const [step, setStep] = useQueryState("step", parseAsInteger.withDefault(change ? 2 : 1));
  const [done, setDone] = useState<{ name: string; total: number | null } | null>(null);

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-canvas px-4 pt-6 pb-10 sm:pt-14">
      <div className="mx-auto w-full max-w-[640px] overflow-hidden rounded-card border border-line bg-surface">
        {done ? (
          <StepDone name={done.name} total={done.total} />
        ) : step >= 2 ? (
          <StepPick data={data} onBack={() => void setStep(1)} onDone={setDone} change={change} />
        ) : (
          <StepSignIn onContinue={() => void setStep(2)} />
        )}
      </div>
    </div>
  );
}

function StepSignIn({ onContinue }: { onContinue: () => void }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  // Already signed in with the business.manage scope: skip the Google round trip.
  const locations = useQuery(trpc.google.locations.queryOptions({ projectId }, { retry: false, staleTime: 60_000 }));
  const linked = locations.isSuccess;

  return (
    <>
      <div className="flex flex-col gap-5 p-6 sm:p-9">
        <div className="flex items-center gap-3">
          <PinTile size={48}>
            <MapPin className="size-5" strokeWidth={1.8} />
          </PinTile>
          <div className="flex flex-col">
            <span className="text-[13px] text-dim">Step 1 of 2</span>
            <h1 className="text-[22px] font-semibold tracking-[-0.01em]">Connect your Google Business Profile</h1>
          </div>
        </div>
        <p className="text-sm leading-relaxed text-ink-3">
          Sign in with the Google account that manages your business on Google Maps. We&apos;ll use it to bring in
          your reviews and post replies. Nothing is posted without your settings allowing it.
        </p>
        <ul className="flex flex-col gap-4">
          {PERKS.map((p) => (
            <li key={p.title} className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[8px] bg-coral-soft text-coral-deep">
                <p.icon className="size-4" strokeWidth={1.8} />
              </span>
              <span className="flex flex-col">
                <span className="text-sm font-semibold text-ink">{p.title}</span>
                <span className="text-[13px] text-dim">{p.text}</span>
              </span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={linked ? onContinue : signIn}
          className="flex h-11 w-full items-center justify-center gap-2.5 rounded-control border border-line-strong bg-surface text-[15px] font-semibold text-ink hover:bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral"
        >
          <span className="flex size-5 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-white">G</span>
          Continue with Google
        </button>
        <p className="flex items-center gap-2 text-xs text-dim">
          <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
          We only ask to read reviews and post replies. You can disconnect any time in Settings.
        </p>
      </div>
      <AccessFooter />
    </>
  );
}

function AccessFooter() {
  return (
    <div className="border-t border-line bg-sidebar px-6 py-4 text-[13px] text-ink-3 sm:px-9">
      Don&apos;t have access to your Google listing?{" "}
      <RequestDialog defaultSubject="Set up my Google reviews">
        <span className="font-medium text-coral-text hover:underline">Ask us to set it up</span>
      </RequestDialog>{" "}
      ·{" "}
      <a
        href={docsUrl("client-hub/google-reviews#get-access-to-your-listing")}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-coral-text hover:underline"
      >
        How to get access
      </a>
    </div>
  );
}

function StepPick({
  data,
  onBack,
  onDone,
  change,
}: {
  data: GoogleData;
  onBack: () => void;
  onDone: (d: { name: string; total: number | null }) => void;
  change?: boolean;
}) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const locations = useQuery(trpc.google.locations.queryOptions({ projectId }, { retry: false }));
  const list = useMemo(() => locations.data?.locations ?? [], [locations.data]);
  const [picked, setPicked] = useState<string | null>(null);

  // Pre-select the listing whose website matches this project (the client still confirms).
  useEffect(() => {
    if (picked || !list.length) return;
    const free = list.filter((l) => !l.connectedTo);
    setPicked(pickLocation(free.length ? free : list, { domain: data.domain, name: data.projectName })?.location ?? null);
  }, [list, picked, data.domain, data.projectName]);

  const choice = list.find((l) => l.location === picked) ?? null;
  const connect = useMutation(
    trpc.google.connect.mutationOptions({
      // The page re-reads once they leave the done screen (it would swap to the reviews right away).
      onSuccess: ({ name }) => onDone({ name, total: choice?.total ?? null }),
      onError: (error) => toast.error(error.message),
    })
  );

  // Not signed in with the right scope (or the Google token expired): back to step 1's button.
  if (locations.error?.data?.code === "PRECONDITION_FAILED") {
    return <StepSignIn onContinue={() => void locations.refetch()} />;
  }

  return (
    <div className="flex flex-col gap-5 p-6 sm:p-9">
      <div className="flex flex-col gap-1">
        <span className="text-[13px] text-dim">
          {change ? "Change business" : "Step 2 of 2"}
          {locations.data?.email ? ` · Signed in as ${locations.data.email}` : ""}
        </span>
        <h1 className="text-[22px] font-semibold tracking-[-0.01em]">Which business is this website for?</h1>
        {list.length > 0 && (
          <p className="text-sm text-ink-3">
            This Google account manages {list.length} business{list.length === 1 ? "" : "es"}.{" "}
            {data.domain ? (
              <>
                Pick the one for <span className="font-semibold text-ink">{data.domain}</span>.
              </>
            ) : (
              "Pick the one for this website."
            )}
          </p>
        )}
      </div>

      {locations.isPending ? (
        <div className="flex flex-col gap-2.5">
          <Skeleton className="h-[66px] rounded-inner" />
          <Skeleton className="h-[66px] rounded-inner" />
        </div>
      ) : locations.isError ? (
        <p className="text-sm text-danger">{handleCmsError(locations.error, "Couldn't read your businesses.")}</p>
      ) : list.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-inner border border-line bg-sidebar p-5">
          <span className="text-sm font-semibold text-ink">This Google account doesn&apos;t manage any businesses</span>
          <span className="text-[13px] text-dim">
            Sign in with the account that manages your listing on Google Maps, or let us set it up for you.
          </span>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={signIn}>
              Use another Google account
            </Button>
            <RequestDialog defaultSubject="Set up my Google reviews">
              <span className="inline-flex h-8 items-center px-1 text-[13px] font-medium text-coral-text hover:underline">
                Ask us to set it up
              </span>
            </RequestDialog>
          </div>
        </div>
      ) : (
        <div role="radiogroup" aria-label="Google business" className="flex flex-col gap-2.5">
          {list.map((l) => (
            <LocationRow key={l.location} location={l} checked={picked === l.location} onPick={() => setPicked(l.location)} />
          ))}
        </div>
      )}

      {list.length > 0 && (
        <p className="text-[13px] text-dim">Each website connects to one business. You can change it later in Settings.</p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {change ? (
          <ButtonLink href="/google/settings">Back</ButtonLink>
        ) : (
          <Button onClick={onBack}>Back</Button>
        )}
        {list.length > 0 && (
          <Button
            variant="primary"
            disabled={!choice || !!choice.connectedTo || connect.isPending}
            onClick={() => choice && connect.mutate({ projectId, account: choice.account, location: choice.location })}
          >
            {connect.isPending ? "Connecting…" : "Connect this business"}
          </Button>
        )}
      </div>
    </div>
  );
}

function LocationRow({ location: l, checked, onPick }: { location: Location; checked: boolean; onPick: () => void }) {
  const taken = !!l.connectedTo;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      disabled={taken}
      onClick={onPick}
      className={cn(
        "flex w-full items-center gap-3.5 rounded-inner border px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral disabled:opacity-60",
        checked ? "border-2 border-coral bg-next-row px-[15px] py-[13px]" : "border-line bg-surface hover:bg-canvas"
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex size-[18px] shrink-0 items-center justify-center rounded-full border-2",
          checked ? "border-ink" : "border-line-strong"
        )}
      >
        {checked && <span className="size-2 rounded-full bg-ink" />}
      </span>
      <PinTile size={36}>
        <MapPin className="size-4" strokeWidth={1.8} />
      </PinTile>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold text-ink">{l.title}</span>
        <span className="truncate text-[13px] text-dim">
          {taken ? `Already connected to ${l.connectedTo}` : (l.address ?? l.accountName)}
        </span>
      </span>
      {l.total != null && (
        <span className="hidden shrink-0 items-center gap-1 text-[13px] text-ink-3 sm:inline-flex">
          <Star className="size-3.5 text-coral" aria-hidden />
          {l.total} review{l.total === 1 ? "" : "s"}
          {l.rating != null && ` · ${l.rating.toFixed(1)}`}
        </span>
      )}
    </button>
  );
}

function StepDone({ name, total }: { name: string; total: number | null }) {
  const invalidate = useInvalidateGoogle();
  return (
    <div className="flex flex-col items-center gap-4 px-6 py-10 text-center sm:px-9">
      <span className="flex size-14 items-center justify-center rounded-full bg-success-soft text-success">
        <Check className="size-7" strokeWidth={2.2} />
      </span>
      <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{name} is connected</h1>
      <p className="max-w-[440px] text-sm leading-relaxed text-ink-3">
        We&apos;re bringing in your {total != null ? `${total} ` : ""}reviews now. AI replies start in{" "}
        <span className="font-semibold text-ink">Suggest</span> mode: the AI writes each reply and you approve it before
        it posts.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <ButtonLink href="/google/settings" onClick={() => void invalidate()}>
          Reply settings
        </ButtonLink>
        <ButtonLink href="/google" variant="primary" onClick={() => void invalidate()}>
          See my reviews
        </ButtonLink>
      </div>
    </div>
  );
}
