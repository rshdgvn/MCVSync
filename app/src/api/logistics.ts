import { api } from "@/api/client";
import { db } from "@/db/schema";
import { withOfflineCache } from "@/lib/offline/offlineCache";
import type { Paginated } from "@/types/inventory";
import type { DeliveryRecord, IncomingOrder, LogisticsSummary, ReadyOrder } from "@/types/logistics";

export interface PageParams {
  page?: number;
  per_page?: number;
}

export interface DeliveryHistoryParams extends PageParams {
  from?: string;
  to?: string;
}

export interface ConfirmDeliveryPayload {
  delivery_date: string;
  received_by: string;
  notes: string | null;
}

const BASE_PATH = "/staff/logistics";

function cachedGet<T>(path: string, params: DeliveryHistoryParams = {}): Promise<T> {
  return withOfflineCache(db.cached_orders, `logistics:${path}:${JSON.stringify(params)}`, async () => {
    const response = await api.get<T>(`${BASE_PATH}/${path}`, { params });
    return response.data;
  });
}

export function getLogisticsSummary(): Promise<LogisticsSummary> {
  return cachedGet("summary");
}

export function listIncomingOrders(params: PageParams): Promise<Paginated<IncomingOrder>> {
  return cachedGet("incoming-orders", params);
}

export function listReadyOrders(params: PageParams): Promise<Paginated<ReadyOrder>> {
  return cachedGet("ready-to-deliver", params);
}

export async function confirmDelivery(id: number, payload: ConfirmDeliveryPayload): Promise<DeliveryRecord> {
  const response = await api.post<DeliveryRecord>(`${BASE_PATH}/ready-to-deliver/${id}/confirm`, payload);
  return response.data;
}

export function listDeliveryHistory(params: DeliveryHistoryParams): Promise<Paginated<DeliveryRecord>> {
  return cachedGet("delivery-history", params);
}
