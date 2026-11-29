import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as ordersApi from "@/api/orders";
import type { OrderPayload } from "@/types/order";

const LIVE_STATUS_QUERY = { staleTime: 0, refetchOnWindowFocus: true } as const;

export const orderKeys = {
  all: ["orders"] as const,
  lists: () => ["orders", "list"] as const,
  list: (params: ordersApi.ListOrdersParams) => ["orders", "list", params] as const,
  detail: (id: number) => ["orders", "detail", id] as const,
};

export const orderQueryOptions = (id: number) =>
  queryOptions({ queryKey: orderKeys.detail(id), queryFn: () => ordersApi.getOrder(id) });

export function useOrdersQuery(params: ordersApi.ListOrdersParams) {
  return useQuery({
    ...LIVE_STATUS_QUERY,
    queryKey: orderKeys.list(params),
    queryFn: () => ordersApi.listOrders(params),
    placeholderData: keepPreviousData,
  });
}

export function useOrderQuery(id: number) {
  return useQuery({ ...LIVE_STATUS_QUERY, ...orderQueryOptions(id) });
}

function useRefreshOrders() {
  const queryClient = useQueryClient();

  return () => queryClient.invalidateQueries({ queryKey: orderKeys.all });
}

export function useSubmitOrderMutation() {
  const refresh = useRefreshOrders();

  return useMutation({
    mutationFn: ({ payload, idempotencyKey }: { payload: OrderPayload; idempotencyKey: string }) =>
      ordersApi.submitOrder(payload, idempotencyKey),
    onSettled: () => void refresh(),
  });
}

export function useResubmitOrderMutation() {
  const refresh = useRefreshOrders();

  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: OrderPayload }) => ordersApi.resubmitOrder(id, payload),
    onSettled: () => void refresh(),
  });
}

export function useOrderActionMutation(id: number) {
  const refresh = useRefreshOrders();

  return useMutation({
    mutationFn: (action: ordersApi.SimpleOrderAction) => ordersApi.runOrderAction(id, action),
    onSettled: refresh,
  });
}

export function useReportIssueMutation(id: number) {
  const refresh = useRefreshOrders();

  return useMutation({
    mutationFn: (description: string) => ordersApi.reportOrderIssue(id, description),
    onSettled: refresh,
  });
}
