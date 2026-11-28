import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as dispatchApi from "@/api/dispatch";
import { getSalesHome } from "@/api/salesHome";
import { cofKeys, refreshCofFollowUps } from "@/hooks/useClientOrderForms";

const HOME_STALE_MS = 30_000;

export const followUpKeys = {
  home: () => [...cofKeys.followUps(), "home"] as const,
  dispatchQueue: (page: number) => [...cofKeys.followUps(), "dispatch-queue", page] as const,
  dispatchLog: (page: number) => [...cofKeys.followUps(), "dispatch-log", page] as const,
};

export function useSalesHomeQuery(enabled = true) {
  return useQuery({
    queryKey: followUpKeys.home(),
    queryFn: getSalesHome,
    staleTime: HOME_STALE_MS,
    refetchOnWindowFocus: true,
    enabled,
  });
}

export function useDispatchQueueQuery(page: number) {
  return useQuery({
    queryKey: followUpKeys.dispatchQueue(page),
    queryFn: () => dispatchApi.listDispatchQueue(page),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });
}

export function useDispatchLogQuery(page: number, enabled: boolean) {
  return useQuery({
    queryKey: followUpKeys.dispatchLog(page),
    queryFn: () => dispatchApi.listDispatchLog(page),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useApproveDispatchMutation(id: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (note: string | null) => dispatchApi.approveDispatch(id, note),
    onSuccess: () =>
      Promise.all([refreshCofFollowUps(queryClient), queryClient.invalidateQueries({ queryKey: cofKeys.detail(id) })]),
  });
}

export function useHoldDispatchMutation(id: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (note: string) => dispatchApi.holdDispatch(id, note),
    onSuccess: () =>
      Promise.all([refreshCofFollowUps(queryClient), queryClient.invalidateQueries({ queryKey: cofKeys.detail(id) })]),
  });
}
