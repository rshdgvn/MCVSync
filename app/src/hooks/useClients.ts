import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as clientsApi from "@/api/clients";
import * as discountsApi from "@/api/discounts";
import { salesCatalogKeys } from "@/hooks/useClientOrderForms";

const ZONES_STALE_MS = 10 * 60_000;

export const clientKeys = {
  all: ["clients"] as const,
  lists: () => [...clientKeys.all, "list"] as const,
  list: (params: clientsApi.ListClientsParams) => [...clientKeys.lists(), params] as const,
  detail: (id: number) => [...clientKeys.all, "detail", id] as const,
  insights: (id: number) => [...clientKeys.all, "insights", id] as const,
  ordersOf: (id: number) => [...clientKeys.all, "orders", id] as const,
  orders: (id: number, page: number) => [...clientKeys.ordersOf(id), page] as const,
  zones: () => ["zones"] as const,
};

export const discountKeys = {
  all: ["client-discounts"] as const,
  list: (params: discountsApi.ListDiscountsParams) => [...discountKeys.all, "list", params] as const,
  history: (clientId: number, itemId: number) => [...discountKeys.all, "history", clientId, itemId] as const,
};

export function useClientsQuery(params: clientsApi.ListClientsParams) {
  return useQuery({
    queryKey: clientKeys.list(params),
    queryFn: () => clientsApi.listClients(params),
    placeholderData: keepPreviousData,
  });
}

export function useClientQuery(id: number, enabled = true) {
  return useQuery({ queryKey: clientKeys.detail(id), queryFn: () => clientsApi.getClient(id), enabled });
}

export function useClientInsightsQuery(id: number) {
  return useQuery({ queryKey: clientKeys.insights(id), queryFn: () => clientsApi.getClientInsights(id) });
}

export function useClientOrdersQuery(id: number, page: number) {
  return useQuery({
    queryKey: clientKeys.orders(id, page),
    queryFn: () => clientsApi.listClientOrders(id, page),
    placeholderData: keepPreviousData,
  });
}

export function useZonesQuery() {
  return useQuery({ queryKey: clientKeys.zones(), queryFn: clientsApi.listZones, staleTime: ZONES_STALE_MS });
}

export function useCreateClientMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: clientsApi.createClient,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: clientKeys.lists() }),
  });
}

export function useDiscountsQuery(params: discountsApi.ListDiscountsParams, enabled = true) {
  return useQuery({
    queryKey: discountKeys.list(params),
    queryFn: () => discountsApi.listDiscounts(params),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useDiscountHistoryQuery(clientId: number, itemId: number) {
  return useQuery({
    queryKey: discountKeys.history(clientId, itemId),
    queryFn: () => discountsApi.discountHistory(clientId, itemId),
  });
}

export function useSetDiscountMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: discountsApi.setDiscount,
    onSuccess: (_discount, payload) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: discountKeys.all }),
        queryClient.invalidateQueries({ queryKey: salesCatalogKeys.discounts(payload.client_id) }),
      ]),
  });
}
