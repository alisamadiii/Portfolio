"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { queryClient, useTRPC } from "@workspace/trpc/client";
import { applyStatusRules } from "@workspace/trpc/lib/lead-tracker/shared";

/**
 * Saves a change to one lead. The table and the side panel show it at once
 * and go back to what was there if Lead Tracker refuses it.
 */
export const useUpdateLead = () => {
  const trpc = useTRPC();
  const listKey = trpc.leadTracker.list.queryKey();

  return useMutation(
    trpc.leadTracker.update.mutationOptions({
      onMutate: async ({ placeId, patch }) => {
        const getKey = trpc.leadTracker.get.queryKey({ placeId });
        await Promise.all([
          queryClient.cancelQueries({ queryKey: listKey }),
          queryClient.cancelQueries({ queryKey: getKey }),
        ]);
        const previousList = queryClient.getQueryData(listKey);
        const previousLead = queryClient.getQueryData(getKey);
        const applied = applyStatusRules(patch);

        queryClient.setQueryData(listKey, (old) =>
          old?.map((lead) =>
            lead.placeId === placeId ? { ...lead, ...applied } : lead
          )
        );
        queryClient.setQueryData(getKey, (old) =>
          old ? { ...old, lead: { ...old.lead, ...applied } } : old
        );
        return { previousList, previousLead };
      },
      onError: (error, { placeId }, context) => {
        queryClient.setQueryData(listKey, context?.previousList);
        queryClient.setQueryData(
          trpc.leadTracker.get.queryKey({ placeId }),
          context?.previousLead
        );
        toast.error(error.message);
      },
      onSettled: (_data, _error, { placeId }) => {
        queryClient.invalidateQueries({ queryKey: listKey });
        queryClient.invalidateQueries({
          queryKey: trpc.leadTracker.get.queryKey({ placeId }),
        });
      },
    })
  );
};
