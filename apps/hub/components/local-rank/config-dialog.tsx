"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import {
  DEFAULT_RADIUS_MILES,
  GRID_SIZES,
  MAX_KEYWORDS,
  RADIUS_MAX,
  RADIUS_MIN,
  looksLikeBusinessName,
  normalizeKeywords,
  pointCount,
} from "@workspace/trpc/lib/local-rank-shared";
import { useTRPC } from "@workspace/trpc/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog";
import { Spinner } from "@workspace/ui/components/spinner";

import { Button } from "@/components/ds/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ds/ui/field";
import { useProjectId } from "@/hooks/use-repo";
import { handleCmsError } from "@/lib/trpc-errors";

export type ConfigValues = { gridSize: number; radiusMiles: number; keywords: string[] };

const schema = z.object({
  gridSize: z.coerce.number().int(),
  radiusMiles: z.coerce
    .number({ invalid_type_error: "Enter a number of miles." })
    .min(RADIUS_MIN, `At least ${RADIUS_MIN} mile.`)
    .max(RADIUS_MAX, `At most ${RADIUS_MAX} miles.`),
  keywords: z.string().refine((s) => normalizeKeywords(s.split("\n")).length > 0, "Add at least one keyword."),
});
type FormValues = z.infer<typeof schema>;

/** Grid size, radius and keywords. `initial` = editing; absent = first setup. */
export function ConfigDialog({
  open,
  onOpenChange,
  initial,
  businessName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: ConfigValues;
  /** Used to warn when a keyword is just the business's own name. */
  businessName: string | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        {open && <Content initial={initial} businessName={businessName} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Content({
  initial,
  businessName,
  onClose,
}: {
  initial?: ConfigValues;
  businessName: string | null;
  onClose: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const projectId = useProjectId();
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    // Same cast as company.tsx: hoisted zod v4 types leak into the resolver
    // signature while the app itself is on zod v3.
    resolver: zodResolver(schema as unknown as Parameters<typeof zodResolver>[0]),
    defaultValues: {
      gridSize: initial?.gridSize ?? 7,
      radiusMiles: initial?.radiusMiles ?? DEFAULT_RADIUS_MILES,
      keywords: initial?.keywords.join("\n") ?? "",
    },
  });
  const setup = useMutation(
    trpc.localRank.setup.mutationOptions({
      onSuccess: () => {
        toast.success(initial ? "Grid updated." : "Local Rank is set up.");
        void queryClient.invalidateQueries({ queryKey: trpc.localRank.pathKey() });
        onClose();
      },
      onError: (error) => toast.error(handleCmsError(error, "Couldn't save the grid.")),
    })
  );
  const size = Number(watch("gridSize")) || 7;
  const brandKeywords = normalizeKeywords((watch("keywords") ?? "").split("\n")).filter((k) =>
    looksLikeBusinessName(k, businessName)
  );

  return (
    <form
      onSubmit={handleSubmit((values) =>
        setup.mutate({ projectId, ...values, keywords: normalizeKeywords(values.keywords.split("\n")) })
      )}
      className="flex flex-col gap-5"
    >
      <DialogHeader>
        <DialogTitle>{initial ? "Grid settings" : "Set up Local Rank"}</DialogTitle>
        <DialogDescription>
          The grid is centered on your Google listing from Settings. Each scan searches one keyword from every
          point on it.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Grid size" hint={`${pointCount(size)} points per scan`}>
          <Select {...register("gridSize")}>
            {GRID_SIZES.map((n) => (
              <option key={n} value={n}>
                {n} x {n}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Radius (miles)"
          hint="From your listing to the edge. Urban 1 to 2 mi, suburban 5, rural 10. If most points come back red, shrink it."
        >
          <Input type="number" step="0.5" min={RADIUS_MIN} max={RADIUS_MAX} {...register("radiusMiles")} />
          {errors.radiusMiles && <span className="mt-1 block text-[13px] text-danger">{errors.radiusMiles.message}</span>}
        </Field>
      </div>
      <Field
        label="Keywords"
        hint={`One per line, up to ${MAX_KEYWORDS}. The service people search for, like "auto repair" or "mechanic near me", never your business name.`}
      >
        <Textarea rows={5} placeholder={"auto repair\nmechanic near me\noil change"} {...register("keywords")} />
        {errors.keywords && <span className="mt-1 block text-[13px] text-danger">{errors.keywords.message}</span>}
        {brandKeywords.length > 0 && (
          <span className="mt-1.5 block rounded-inner bg-warning-soft px-3 py-2 text-[13px] text-ink">
            &ldquo;{brandKeywords[0]}&rdquo; is your business name. People who search it already know you, so the
            map shows only 1 or 100+. Use the service they&apos;d search for instead.
          </span>
        )}
      </Field>
      <DialogFooter>
        <Button onClick={onClose} disabled={setup.isPending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={setup.isPending} icon={setup.isPending ? <Spinner /> : undefined}>
          {initial ? "Save" : "Set up"}
        </Button>
      </DialogFooter>
    </form>
  );
}
