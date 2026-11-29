import { api } from "@/api/client";
import type { Paginated } from "@/types/inventory";
import type {
  AnalyticsPeriod,
  ClientInsightRow,
  ClientInsightSort,
  ExpiryAlert,
  ItemPerformanceRow,
  ItemPerformanceSort,
  SalesOverview,
} from "@/types/salesAnalytics";

export interface ClientInsightsParams {
  page: number;
  search?: string;
  sort: ClientInsightSort;
}

export interface ItemPerformanceParams {
  page: number;
  search?: string;
  sort: ItemPerformanceSort;
  period: AnalyticsPeriod;
}

export interface ExpiryAlertsParams {
  page?: number;
  per_page?: number;
  suggested?: 1;
}

const BASE_PATH = "/staff/sales";

export async function getSalesOverview(period: AnalyticsPeriod): Promise<SalesOverview> {
  const response = await api.get<SalesOverview>(`${BASE_PATH}/analytics`, { params: { period } });
  return response.data;
}

export async function listClientInsights(params: ClientInsightsParams): Promise<Paginated<ClientInsightRow>> {
  const response = await api.get<Paginated<ClientInsightRow>>(`${BASE_PATH}/analytics/clients`, { params });
  return response.data;
}

export async function listItemPerformance(params: ItemPerformanceParams): Promise<Paginated<ItemPerformanceRow>> {
  const response = await api.get<Paginated<ItemPerformanceRow>>(`${BASE_PATH}/analytics/items`, { params });
  return response.data;
}

export async function listExpiryAlerts(params: ExpiryAlertsParams): Promise<Paginated<ExpiryAlert>> {
  const response = await api.get<Paginated<ExpiryAlert>>(`${BASE_PATH}/expiry-alerts`, { params });
  return response.data;
}
