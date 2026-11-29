import { api } from "@/api/client";
import { db } from "@/db/schema";
import { withOfflineCache } from "@/lib/offline/offlineCache";
import type { Order, OrderList, OrderPayload, OrderStatus } from "@/types/order";

export interface ListOrdersParams {
  page?: number;
  status?: OrderStatus;
}

export type SimpleOrderAction = "confirm" | "cancel" | "request-cancellation";

export function listOrders(params: ListOrdersParams): Promise<OrderList> {
  return withOfflineCache(db.cached_orders, `list:${params.status ?? "all"}:${params.page ?? 1}`, async () => {
    const response = await api.get<OrderList>("/portal/orders", { params });
    return response.data;
  });
}

export function getOrder(id: number): Promise<Order> {
  return withOfflineCache(db.cached_orders, `order:${id}`, async () => {
    const response = await api.get<Order>(`/portal/orders/${id}`);
    return response.data;
  });
}

export async function submitOrder(payload: OrderPayload, idempotencyKey: string): Promise<Order> {
  const response = await api.post<Order>("/portal/orders", payload, { headers: { "Idempotency-Key": idempotencyKey } });
  return response.data;
}

export async function resubmitOrder(id: number, payload: OrderPayload): Promise<Order> {
  const response = await api.post<Order>(`/portal/orders/${id}/resubmit`, payload);
  return response.data;
}

export async function runOrderAction(id: number, action: SimpleOrderAction): Promise<Order> {
  const response = await api.post<Order>(`/portal/orders/${id}/${action}`);
  return response.data;
}

export async function reportOrderIssue(id: number, description: string): Promise<Order> {
  const response = await api.post<Order>(`/portal/orders/${id}/report-issue`, { description });
  return response.data;
}
