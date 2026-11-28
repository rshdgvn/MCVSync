import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as logisticsApi from "@/api/logistics";

export const logisticsKeys = {
  all: ["logistics"] as const,
  summary: () => [...logisticsKeys.all, "summary"] as const,
  incoming: (params: logisticsApi.PageParams) => [...logisticsKeys.all, "incoming", params] as const,
  ready: (params: logisticsApi.PageParams) => [...logisticsKeys.all, "ready", params] as const,
  history: (params: logisticsApi.DeliveryHistoryParams) => [...logisticsKeys.all, "history", params] as const,
};

const FIELD_QUERY = { staleTime: 0, refetchOnWindowFocus: true, networkMode: "offlineFirst" } as const;

export function useLogisticsSummaryQuery(enabled = true) {
  return useQuery({ queryKey: logisticsKeys.summary(), queryFn: logisticsApi.getLogisticsSummary, enabled, ...FIELD_QUERY });
}

export function useIncomingOrdersQuery(params: logisticsApi.PageParams) {
  return useQuery({
    queryKey: logisticsKeys.incoming(params),
    queryFn: () => logisticsApi.listIncomingOrders(params),
    placeholderData: keepPreviousData,
    ...FIELD_QUERY,
  });
}

export function useReadyOrdersQuery(params: logisticsApi.PageParams) {
  return useQuery({
    queryKey: logisticsKeys.ready(params),
    queryFn: () => logisticsApi.listReadyOrders(params),
    placeholderData: keepPreviousData,
    ...FIELD_QUERY,
  });
}

export function useDeliveryHistoryQuery(params: logisticsApi.DeliveryHistoryParams, enabled: boolean) {
  return useQuery({
    queryKey: logisticsKeys.history(params),
    queryFn: () => logisticsApi.listDeliveryHistory(params),
    placeholderData: keepPreviousData,
    enabled,
    ...FIELD_QUERY,
  });
}

export function useConfirmDeliveryMutation(id: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: logisticsApi.ConfirmDeliveryPayload) => logisticsApi.confirmDelivery(id, payload),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: logisticsKeys.all });
    },
  });
}
