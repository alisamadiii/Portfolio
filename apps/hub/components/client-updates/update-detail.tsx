"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, CircleCheck, Copy, RotateCcw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";

import { useCurrentUser } from "@workspace/auth/hooks/use-user";
import { useTRPC } from "@workspace/trpc/client";
import {
  answeredCount,
  isAnswered,
  isQuestion,
  type ClientUpdateAnswer,
  type ClientUpdateSection,
} from "@workspace/trpc/lib/client-updates-shared";
import type { RouterOutputs } from "@workspace/trpc/routers/_app";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";

import { useProject } from "@/hooks/use-project";
import { useProjectId } from "@/hooks/use-repo";
import { PageHeader } from "@/components/ds/layout/page-header";
import { Badge } from "@/components/ds/ui/badge";
import { Button } from "@/components/ds/ui/button";
import { Card } from "@/components/ds/ui/card";
import { EmptyState, Progress } from "@/components/ds/ui/misc";
import { isAdminUser } from "@/lib/authz-shared";
import { handleCmsError } from "@/lib/trpc-errors";

import { useCopyForAi } from "./copy-for-ai";
import { ContentBlock, QuestionField, RichText } from "./update-blocks";

type Update = RouterOutputs["clientUpdates"]["get"];
type Answers = Record<string, ClientUpdateAnswer>;

const sectionDone = (section: ClientUpdateSection, answers: Answers) => {
  const qs = section.blocks.filter(isQuestion);
  return qs.length > 0 && qs.every((q) => isAnswered(answers[q.id]));
};

const backLink = (
  <Link
    href="/settings/updates"
    className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-dim hover:text-ink"
  >
    <ArrowLeft className="size-4" />
    All updates
  </Link>
);

/** One update, one section per step. Moving on saves what changed. */
export function UpdateDetail({ id }: { id: string }) {
  const trpc = useTRPC();
  const projectId = useProjectId();
  const query = useQuery(trpc.clientUpdates.get.queryOptions({ projectId, id }));

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <Skeleton className="h-[60px] w-full max-w-[320px]" />
        <Skeleton className="h-8 w-full max-w-[480px]" />
        <Skeleton className="h-[320px]" />
      </div>
    );
  }
  if (!query.data) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <Card>
          <EmptyState icon={<ArrowLeft className="size-5" />} title="Update not found" text="It may have been removed." />
        </Card>
      </div>
    );
  }
  return <UpdateSteps row={query.data} />;
}

function UpdateSteps({ row }: { row: Update }) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const canAnswer = useProject()?.role !== "view-only";
  const topRef = useRef<HTMLDivElement>(null);
  const isAdmin = isAdminUser(useCurrentUser().data?.user ?? null);
  const copyForAi = useCopyForAi();

  // Local edits on top of the saved answers; empty = nothing unsaved.
  const [edits, setEdits] = useState<Answers>({});
  const dirty = Object.keys(edits).length > 0;
  const answers = { ...row.answers, ...edits };
  const { answered, total } = answeredCount(row.sections, answers);
  const last = row.sections.length - 1;
  // Open on the first section that still has open questions.
  const [step, setStep] = useState(() => {
    const i = row.sections.findIndex((s) => s.blocks.some(isQuestion) && !sectionDone(s, row.answers));
    return i === -1 ? 0 : i;
  });
  const section = row.sections[step]!;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = useMutation(
    trpc.clientUpdates.saveAnswers.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: trpc.clientUpdates.get.queryKey({ projectId, id: row.id }) });
        void queryClient.invalidateQueries({ queryKey: trpc.clientUpdates.list.queryKey({ projectId }) });
        setEdits({});
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't save your answers.")),
    })
  );

  const persist = async () => {
    if (!dirty || !canAnswer) return true;
    try {
      await save.mutateAsync({ projectId, id: row.id, answers: edits });
      return true;
    } catch {
      return false;
    }
  };

  const goTo = async (next: number) => {
    if (next === step || !(await persist())) return;
    setStep(next);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const finish = async () => {
    if (!(await persist())) return;
    toast.success("Thank you! Your answers are saved.");
    router.push("/settings/updates");
  };

  const setDone = useMutation(
    trpc.clientUpdates.setDone.mutationOptions({
      onSuccess: async (_, vars) => {
        toast.success(vars.done ? "Marked as done. It no longer shows as a to-do." : "Reopened.");
        await queryClient.invalidateQueries({ queryKey: trpc.clientUpdates.get.queryKey({ projectId, id: row.id }) });
        void queryClient.invalidateQueries({ queryKey: trpc.clientUpdates.list.queryKey({ projectId }) });
      },
      onError: (e) => toast.error(handleCmsError(e, "Couldn't change the status.")),
    })
  );
  const markedDone = row.completedAt != null;

  const setAnswer = (qid: string, value: ClientUpdateAnswer) => setEdits((prev) => ({ ...prev, [qid]: value }));

  return (
    <div ref={topRef} className="flex scroll-mt-6 flex-col gap-6 pb-24">
      {backLink}
      <PageHeader
        title={row.title}
        description={
          total > 0 ? "One step at a time. Your answers save each time you continue, so you can stop and come back." : undefined
        }
        pill={markedDone && <Badge tone="success" dot>Done</Badge>}
        actions={
          isAdmin && (
            <div className="flex flex-wrap gap-2">
              {/* Admin only: close it with questions left, so it stops showing as a to-do. */}
              {total > 0 && (
                <Button
                  icon={markedDone ? <RotateCcw className="size-4" /> : <CircleCheck className="size-4" />}
                  disabled={setDone.isPending}
                  onClick={() => setDone.mutate({ projectId, id: row.id, done: !markedDone })}
                >
                  {markedDone ? "Reopen" : "Mark as done"}
                </Button>
              )}
              {/* Admin only: questions + answers (unsaved edits included) as a brief for Claude. */}
              <Button
                icon={copyForAi.copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                onClick={() => void copyForAi.copy({ ...row, answers })}
              >
                Copy for AI
              </Button>
            </div>
          )
        }
      />

      <div className="flex flex-col gap-3">
        {total > 0 && (
          <div className="flex items-center gap-3 text-[13px] text-dim">
            <Progress value={(answered / total) * 100} className="w-40" />
            {answered} of {total} answered
          </div>
        )}
        <StepNav
          sections={row.sections}
          answers={answers}
          current={step}
          disabled={save.isPending}
          onPick={(i) => void goTo(i)}
        />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          className="flex flex-col gap-6"
          initial={{ opacity: 0, y: 8, filter: "blur(4px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -8, filter: "blur(4px)" }}
          transition={{ type: "spring", duration: 0.35, bounce: 0 }}
        >
          {step === 0 && row.intro && (
            <Card className="px-6 py-5">
              <p className="whitespace-pre-line text-sm leading-relaxed text-ink-3">
                <RichText text={row.intro} />
              </p>
            </Card>
          )}

          <Card className="overflow-hidden">
            <div className="flex flex-col gap-1.5 border-b border-line bg-sidebar px-6 py-4">
              <span className="text-[13px] text-dim">
                Step {step + 1} of {row.sections.length}
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-base font-semibold">{section.title}</h2>
                {section.urgent && <Badge tone="warning">Urgent</Badge>}
              </div>
              {section.why && (
                <p className="whitespace-pre-line text-[13px] leading-relaxed text-dim">
                  <span className="font-semibold text-ink-3">Why we ask: </span>
                  <RichText text={section.why} />
                </p>
              )}
            </div>
            <div className="flex flex-col gap-6 px-6 py-5">
              {section.blocks.map((block, b) =>
                isQuestion(block) ? (
                  <QuestionField
                    key={block.id}
                    block={block}
                    value={answers[block.id]}
                    onChange={(v) => setAnswer(block.id, v)}
                    disabled={!canAnswer || save.isPending}
                  />
                ) : (
                  <ContentBlock key={b} block={block} />
                )
              )}
            </div>
          </Card>
        </motion.div>
      </AnimatePresence>

      <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface px-5 py-3">
        <Button disabled={step === 0 || save.isPending} icon={<ArrowLeft className="size-4" />} onClick={() => void goTo(step - 1)}>
          Back
        </Button>
        <span className="hidden text-[13px] text-dim sm:inline">
          {save.isPending ? "Saving..." : dirty ? "Unsaved answers on this step" : `Step ${step + 1} of ${row.sections.length}`}
        </span>
        {step < last ? (
          <Button
            variant="primary"
            disabled={save.isPending}
            trailingIcon={<ArrowRight className="size-4" />}
            onClick={() => void goTo(step + 1)}
          >
            {dirty && canAnswer ? "Save and continue" : "Continue"}
          </Button>
        ) : (
          <Button variant="primary" disabled={save.isPending} icon={<Check className="size-4" />} onClick={() => void finish()}>
            {canAnswer ? "Save and finish" : "Done"}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Numbered steps joined by a line. Done = green check, current = ink. Any step can be opened. */
function StepNav({
  sections,
  answers,
  current,
  disabled,
  onPick,
}: {
  sections: ClientUpdateSection[];
  answers: Answers;
  current: number;
  disabled: boolean;
  onPick: (i: number) => void;
}) {
  return (
    <nav aria-label="Steps" className="-mx-1 overflow-x-auto px-1 py-1">
      <ol className="flex min-w-max items-center">
        {sections.map((s, i) => {
          const active = i === current;
          const done = sectionDone(s, answers);
          return (
            <li key={s.id} className="flex items-center">
              {i > 0 && (
                <span
                  aria-hidden
                  className={cn("h-px w-4 transition-colors duration-300 sm:w-6", i <= current ? "bg-ink-3" : "bg-line")}
                />
              )}
              <button
                type="button"
                title={s.title}
                aria-label={`Step ${i + 1}: ${s.title}${done ? " (done)" : ""}`}
                aria-current={active ? "step" : undefined}
                disabled={disabled}
                onClick={() => onPick(i)}
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-full border text-[13px] font-semibold transition-colors duration-200",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2",
                  active
                    ? "border-inverse bg-inverse text-on-inverse"
                    : done
                      ? "border-success-soft bg-success-soft text-success-text hover:border-success"
                      : "border-line bg-surface text-ink-3 hover:border-line-hover hover:text-ink"
                )}
              >
                {done && !active ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
