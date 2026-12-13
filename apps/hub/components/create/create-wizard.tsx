"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Globe,
  Loader2,
  MapPin,
  Phone,
  Search,
  Star,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { cn } from "@workspace/ui/lib/utils";

import { useTRPC } from "@workspace/trpc/client";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";

import { PlaceMap } from "@/components/create/place-map";
import { Button as DsButton } from "@/components/ds/ui/button";
import {
  Input as DsInput,
  Textarea as DsTextarea,
  Field,
} from "@/components/ds/ui/field";
import { AddWebsite } from "@/components/project/add-website";
import { NameLinkHint, useNameCheck } from "@/components/project/name-link-hint";

import { selectProject } from "@/app/actions/workspace";

type Place = RouterOutputs["workspace"]["placeDetails"];
type Business = {
  name: string;
  phone: string;
  address: string;
  website: string;
  hours: string;
};

type StepKey = "you" | "business" | "details" | "setup" | "website";
const STEP_LABELS: Record<StepKey, string> = {
  you: "You",
  business: "Find",
  details: "Details",
  setup: "Setup",
  website: "Website",
};
const EMPTY_BUSINESS: Business = {
  name: "",
  phone: "",
  address: "",
  website: "",
  hours: "",
};

// Onboarding-only controls: taller and rounder than the hub DS defaults.
function Button({
  className,
  ...props
}: React.ComponentProps<typeof DsButton>) {
  return (
    <DsButton
      className={cn("h-11 rounded-xl! px-5 text-[15px]", className)}
      {...props}
    />
  );
}
function Input({ className, ...props }: React.ComponentProps<typeof DsInput>) {
  return (
    <DsInput
      className={cn("h-12 rounded-xl! px-4 text-[15px]", className)}
      {...props}
    />
  );
}
function Textarea({
  className,
  ...props
}: React.ComponentProps<typeof DsTextarea>) {
  return (
    <DsTextarea
      className={cn("rounded-xl! px-4 py-3 text-[15px]", className)}
      {...props}
    />
  );
}

const slide = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 24, filter: "blur(4px)" }),
  center: { opacity: 1, x: 0, filter: "blur(0px)" },
  exit: (dir: number) => ({ opacity: 0, x: dir * -24, filter: "blur(4px)" }),
};

export function CreateWizard({
  defaultName,
  firstRun,
}: {
  defaultName: string;
  /** First workspace after sign-up: ask for the person's name too. */
  firstRun: boolean;
}) {
  const steps: StepKey[] = firstRun
    ? ["you", "business", "details", "setup", "website"]
    : ["business", "details", "setup", "website"];
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const [name, setName] = useState(defaultName);
  const [place, setPlace] = useState<Place | null>(null);
  const [business, setBusiness] = useState<Business>(EMPTY_BUSINESS);
  const [projectId, setProjectId] = useState<string | null>(null);
  const step = steps[index]!;

  const go = (key: StepKey) => {
    const next = steps.indexOf(key);
    setDir(next > index ? 1 : -1);
    setIndex(next);
  };

  const confirmPlace = (p: Place | null) => {
    setPlace(p);
    setBusiness(
      p
        ? {
            name: p.name,
            phone: p.phone ?? "",
            address: p.address ?? "",
            website: p.website ?? "",
            hours: p.hours ?? "",
          }
        : { ...EMPTY_BUSINESS, name: business.name }
    );
    go("details");
  };

  return (
    <div className="bg-canvas text-ink flex min-h-dvh flex-col">
      <header className="flex h-16 items-center justify-between px-6">
        <span className="text-sm font-semibold">Client Hub</span>
        {!firstRun && !projectId && (
          <a
            href="/"
            className="text-dim hover:text-ink text-[13px] transition-colors"
          >
            Cancel
          </a>
        )}
      </header>

      <main className="flex flex-1 flex-col items-center px-4 pt-6 pb-16 sm:pt-12">
        <Progress steps={steps} index={index} />

        <div className="relative mt-8 w-full max-w-lg">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.div
              key={step}
              custom={dir}
              variants={slide}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ type: "spring", duration: 0.45, bounce: 0 }}
            >
              {step === "you" && (
                <StepName
                  name={name}
                  onChange={setName}
                  onNext={() => go("business")}
                />
              )}
              {step === "business" && (
                <StepFind
                  initial={place}
                  onBack={firstRun ? () => go("you") : undefined}
                  onConfirm={confirmPlace}
                />
              )}
              {step === "details" && (
                <StepDetails
                  business={business}
                  onChange={setBusiness}
                  fromGoogle={Boolean(place)}
                  onBack={() => go("business")}
                  onNext={() => go("setup")}
                />
              )}
              {step === "setup" && (
                <StepSetup
                  name={firstRun ? name : undefined}
                  business={business}
                  placeId={place?.placeId}
                  hasPlace={Boolean(place)}
                  onBack={() => go("details")}
                  onCreated={(id) => {
                    setProjectId(id);
                    go("website");
                  }}
                />
              )}
              {step === "website" && projectId && (
                <StepWebsite projectId={projectId} />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}

function Progress({ steps, index }: { steps: StepKey[]; index: number }) {
  const step = index;
  return (
    <div className="flex w-full max-w-lg items-center gap-2">
      {steps.map((key, i) => (
        <div key={key} className="flex flex-1 flex-col gap-2">
          <div className="bg-line h-1 overflow-hidden rounded-full">
            <motion.div
              className="bg-coral h-full rounded-full"
              initial={false}
              animate={{ width: i <= step ? "100%" : "0%" }}
              transition={{ type: "spring", duration: 0.5, bounce: 0 }}
            />
          </div>
          <span
            className={cn(
              "text-[13px] transition-colors",
              i <= step ? "text-ink" : "text-faint"
            )}
          >
            {STEP_LABELS[key]}
          </span>
        </div>
      ))}
    </div>
  );
}

function StepTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-[26px] font-semibold tracking-tight">{title}</h1>
      <p className="text-dim mt-1 text-sm">{sub}</p>
    </div>
  );
}

function StepName({
  name,
  onChange,
  onNext,
}: {
  name: string;
  onChange: (v: string) => void;
  onNext: () => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onNext();
      }}
    >
      <StepTitle
        title="Welcome to your Client Hub"
        sub="Let's set up your workspace. It takes about a minute."
      />
      <Field label="What should we call you?">
        <Input
          autoFocus
          value={name}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Your full name"
          maxLength={100}
        />
      </Field>
      <div className="mt-6 flex justify-end">
        <Button
          type="submit"
          variant="primary"
          disabled={!name.trim()}
          trailingIcon={<ArrowRight className="size-4" />}
        >
          Continue
        </Button>
      </div>
    </form>
  );
}

function StepFind({
  initial,
  onBack,
  onConfirm,
}: {
  initial: Place | null;
  onBack?: () => void;
  onConfirm: (place: Place | null) => void;
}) {
  const trpc = useTRPC();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Place | null>(initial);
  const search = useMutation(trpc.workspace.searchPlaces.mutationOptions());
  const details = useMutation(
    trpc.workspace.placeDetails.mutationOptions({ onSuccess: setPicked })
  );

  if (picked) {
    return (
      <div>
        <StepTitle
          title="Is this you?"
          sub="We found this listing on Google Maps."
        />
        <PlaceCard place={picked} />
        <div className="mt-6 flex items-center justify-between">
          <Button variant="outline" onClick={() => setPicked(null)}>
            Not it
          </Button>
          <Button
            variant="primary"
            onClick={() => onConfirm(picked)}
            icon={<Check className="size-4" />}
          >
            Yes, this is me
          </Button>
        </div>
      </div>
    );
  }

  const results = search.data ?? [];

  return (
    <div>
      <StepTitle
        title="Are you on Google Maps?"
        sub="If you have a Google listing, search your business or brand name and city and we'll pull in your details. No listing? Skip this step."
      />
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim().length >= 2) search.mutate({ query: query.trim() });
        }}
      >
        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. Bunny's Donut Shop Jacksonville"
          maxLength={200}
        />
        <Button
          type="submit"
          variant="dark"
          disabled={query.trim().length < 2 || search.isPending}
          icon={
            search.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Search className="size-4" />
            )
          }
        >
          Search
        </Button>
      </form>

      {(search.error || details.error) && (
        <p className="mt-3 text-[13px] text-danger">
          {(search.error ?? details.error)?.message}
        </p>
      )}

      <AnimatePresence initial={false}>
        {search.isSuccess && (
          <motion.ul
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ type: "spring", duration: 0.4, bounce: 0 }}
            className="border-line bg-surface mt-4 overflow-hidden rounded-2xl border"
          >
            {results.length === 0 ? (
              <li className="text-dim px-4 py-3 text-sm">
                No businesses found. Try adding the city.
              </li>
            ) : (
              results.map((r, i) => (
                <motion.li
                  key={r.placeId}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    delay: i * 0.04,
                    type: "spring",
                    duration: 0.35,
                    bounce: 0,
                  }}
                  className="border-divider border-b last:border-b-0"
                >
                  <button
                    type="button"
                    disabled={details.isPending}
                    onClick={() => details.mutate({ placeId: r.placeId })}
                    className="hover:bg-canvas flex w-full items-center gap-3 px-4 py-3 text-left transition-colors disabled:opacity-60"
                  >
                    <MapPin className="text-dim size-4 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {r.name}
                      </span>
                      {r.address && (
                        <span className="text-dim block truncate text-[13px]">
                          {r.address}
                        </span>
                      )}
                    </span>
                    {details.isPending &&
                    details.variables?.placeId === r.placeId ? (
                      <Loader2 className="text-dim size-4 animate-spin" />
                    ) : (
                      <ArrowRight className="text-faint size-4" />
                    )}
                  </button>
                </motion.li>
              ))
            )}
          </motion.ul>
        )}
      </AnimatePresence>

      <div className="mt-6 flex items-center justify-between">
        {onBack ? (
          <Button
            variant="outline"
            onClick={onBack}
            icon={<ArrowLeft className="size-4" />}
          >
            Back
          </Button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => onConfirm(null)}
          className="text-coral-text hover:text-coral-deep text-[13px]"
        >
          I&apos;m not on Google Maps, skip
        </button>
      </div>
    </div>
  );
}

function PlaceCard({ place }: { place: Place }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", duration: 0.45, bounce: 0 }}
      className="border-line bg-surface overflow-hidden rounded-2xl border"
    >
      {place.lat != null && place.lng != null && (
        <PlaceMap lat={place.lat} lng={place.lng} />
      )}
      <div className="space-y-3 p-5">
        <div>
          <p className="text-base font-semibold">{place.name}</p>
          <div className="text-dim mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px]">
            {place.category && <span>{place.category}</span>}
            {place.rating != null && (
              <span className="flex items-center gap-1">
                <Star className="fill-coral text-coral size-3.5" />
                {place.rating.toFixed(1)}
                {place.ratingCount != null && ` (${place.ratingCount})`}
              </span>
            )}
          </div>
        </div>
        <ul className="space-y-1.5 text-sm">
          {place.address && (
            <InfoRow icon={<MapPin className="size-4" />}>
              {place.address}
            </InfoRow>
          )}
          {place.phone && (
            <InfoRow icon={<Phone className="size-4" />}>{place.phone}</InfoRow>
          )}
          {place.website && (
            <InfoRow icon={<Globe className="size-4" />}>
              {place.website
                .replace(/^https?:\/\/(www\.)?/, "")
                .replace(/\/$/, "")}
            </InfoRow>
          )}
        </ul>
      </div>
    </motion.div>
  );
}

function InfoRow({
  icon,
  children,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="text-dim mt-0.5 shrink-0">{icon}</span>
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}

function StepDetails({
  business,
  onChange,
  fromGoogle,
  onBack,
  onNext,
}: {
  business: Business;
  onChange: (b: Business) => void;
  fromGoogle: boolean;
  onBack: () => void;
  onNext: () => void;
}) {
  const set = (key: keyof Business) => (e: { target: { value: string } }) =>
    onChange({ ...business, [key]: e.target.value });
  // Business names are unique: a taken one stops here, not on the last step.
  const nameCheck = useNameCheck(business.name);
  const canContinue = !!business.name.trim() && !nameCheck.taken && !nameCheck.checking;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canContinue) onNext();
      }}
    >
      <StepTitle
        title="Your details"
        sub={
          fromGoogle
            ? "Filled in from Google Maps. Fix anything that's off."
            : "Tell us the basics. You can change these later in Settings."
        }
      />
      <div className="space-y-4">
        <Field
          label="Name"
          hint="Your business, brand, or your own name for a portfolio."
        >
          <Input
            value={business.name}
            onChange={set("name")}
            maxLength={80}
            autoFocus={!fromGoogle}
            aria-invalid={nameCheck.taken}
          />
          <NameLinkHint check={nameCheck} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone" optional>
            <Input
              value={business.phone}
              onChange={set("phone")}
              maxLength={40}
              inputMode="tel"
            />
          </Field>
          <Field label="Website" optional>
            <Input
              value={business.website}
              onChange={set("website")}
              maxLength={255}
              placeholder="www.example.com"
            />
          </Field>
        </div>
        <Field label="Address" optional>
          <Input
            value={business.address}
            onChange={set("address")}
            maxLength={300}
          />
        </Field>
        <Field label="Hours" hint="One line per day." optional>
          <Textarea
            value={business.hours}
            onChange={set("hours")}
            maxLength={1000}
            rows={4}
          />
        </Field>
      </div>
      <div className="mt-6 flex items-center justify-between">
        <Button
          variant="outline"
          onClick={onBack}
          icon={<ArrowLeft className="size-4" />}
        >
          Back
        </Button>
        <Button
          type="submit"
          variant="primary"
          disabled={!canContinue}
          trailingIcon={<ArrowRight className="size-4" />}
        >
          Create my workspace
        </Button>
      </div>
    </form>
  );
}

function StepSetup({
  name,
  business,
  placeId,
  hasPlace,
  onBack,
  onCreated,
}: {
  name?: string;
  business: Business;
  placeId?: string;
  hasPlace: boolean;
  onBack: () => void;
  onCreated: (projectId: string) => void;
}) {
  const trpc = useTRPC();
  const tasks = [
    "Creating your workspace",
    "Saving your details",
    ...(hasPlace ? ["Linking your Google listing"] : []),
  ];
  const [shown, setShown] = useState(0);
  // Result kept in local state off the promise: under StrictMode's dev
  // double-mount the mutation observer drops its link and would sit "pending".
  const { mutateAsync } = useMutation(trpc.workspace.create.mutationOptions());
  const [result, setResult] = useState<
    | { status: "pending" }
    | { status: "success"; projectId: string }
    | { status: "error"; message: string }
  >({ status: "pending" });
  const isSuccess = result.status === "success";
  const isError = result.status === "error";
  const run = () =>
    mutateAsync({
      name: name?.trim() || undefined,
      business: {
        name: business.name.trim(),
        phone: business.phone.trim() || undefined,
        address: business.address.trim() || undefined,
        website: business.website.trim() || undefined,
        hours: business.hours.trim() || undefined,
      },
      placeId,
    }).then(
      ({ projectId }) => setResult({ status: "success", projectId }),
      (error: Error) => setResult({ status: "error", message: error.message })
    );

  // Once per mount; the ref keeps a dev double-mount from creating two projects.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Walk the list while the server works; the last item waits for the result.
  useEffect(() => {
    if (isError) return;
    const last = tasks.length - (isSuccess ? 0 : 1);
    if (shown >= last) return;
    const t = setTimeout(() => setShown((n) => n + 1), isSuccess ? 350 : 1200);
    return () => clearTimeout(t);
  }, [shown, isSuccess, isError, tasks.length]);

  const finished = isSuccess && shown >= tasks.length;
  const projectId = result.status === "success" ? result.projectId : null;
  useEffect(() => {
    if (!finished || !projectId) return;
    const t = setTimeout(() => onCreated(projectId), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, projectId]);

  return (
    <div>
      <StepTitle
        title={finished ? "Workspace created" : "Setting up your workspace"}
        sub={
          finished
            ? "One last step: your website."
            : "This only takes a few seconds."
        }
      />
      <ul className="border-line bg-surface space-y-1 rounded-2xl border p-2">
        {tasks.map((task, i) => {
          const done = i < shown;
          const active = i === shown && !isError;
          return (
            <motion.li
              key={task}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                delay: i * 0.08,
                type: "spring",
                duration: 0.4,
                bounce: 0,
              }}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5"
            >
              <span
                className={cn(
                  "flex size-6 items-center justify-center rounded-full border transition-colors",
                  done
                    ? "border-coral bg-coral text-on-coral"
                    : "border-line-strong text-dim"
                )}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {done ? (
                    <motion.span
                      key="done"
                      initial={{ scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: "spring", duration: 0.35, bounce: 0 }}
                    >
                      <Check className="size-3.5" strokeWidth={3} />
                    </motion.span>
                  ) : active ? (
                    <motion.span key="active" exit={{ opacity: 0 }}>
                      <Loader2 className="size-3.5 animate-spin" />
                    </motion.span>
                  ) : null}
                </AnimatePresence>
              </span>
              <span
                className={cn(
                  "text-sm transition-colors",
                  done || active ? "text-ink" : "text-faint"
                )}
              >
                {task}
              </span>
            </motion.li>
          );
        })}
      </ul>

      {result.status === "error" && (
        <div className="mt-4 space-y-4">
          <p className="text-[13px] text-danger">{result.message}</p>
          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              onClick={onBack}
              icon={<ArrowLeft className="size-4" />}
            >
              Back
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setShown(0);
                setResult({ status: "pending" });
                run();
              }}
            >
              Try again
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function StepWebsite({ projectId }: { projectId: string }) {
  const trpc = useTRPC();
  const [leaving, setLeaving] = useState(false);
  const finish = () => {
    setLeaving(true);
    void selectProject(projectId, "/?created=1");
  };
  // Skipping still gives the workspace a site: the "coming soon" placeholder,
  // hosted in the background. If that fails the workspace stays site-less and
  // Home offers "Add your website".
  const placeholder = useMutation(
    trpc.deploy.attachPlaceholder.mutationOptions({ onSettled: finish })
  );
  const busy = leaving || placeholder.isPending;

  return (
    <div>
      <StepTitle
        title="Add your website"
        sub="Bring your site from GitHub or upload its files. You can also do this later."
      />
      <AddWebsite
        projectId={projectId}
        onDone={finish}
        placeholder={false}
        tileClassName="rounded-2xl py-4"
      />
      <div className="mt-6 flex items-center justify-end">
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => placeholder.mutate({ projectId })}
          icon={busy ? <Loader2 className="size-4 animate-spin" /> : undefined}
          trailingIcon={busy ? undefined : <ArrowRight className="size-4" />}
        >
          Skip, use a placeholder site
        </Button>
      </div>
    </div>
  );
}
