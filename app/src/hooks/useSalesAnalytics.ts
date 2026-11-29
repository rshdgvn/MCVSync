import { keepPreviousData, useQuery } from "@tanstack/react-query";
import * as analyticsApi from "@/api/salesAnalytics";
import type { AnalyticsPeriod } from "@/types/salesAnalytics";

const ANALYTICS_STALE_MS = 60_000;

const analyticsKeys = {
  overview: (period: AnalyticsPeriod) => ["sales-analytics", "overview", period] as const,
  clients: (params: analyticsApi.ClientInsightsParams) => ["sales-analytics", "clients", params] as const,
  items: (params: analyticsApi.ItemPerformanceParams) => ["sales-analytics", "items", params] as const,
  expiry: (params: analyticsApi.ExpiryAlertsParams) => ["sales-expiry-alerts", params] as const,
};

export function useSalesOverviewQuery(period: AnalyticsPeriod) {
  return useQuery({
    queryKey: analyticsKeys.overview(period),
    queryFn: () => analyticsApi.getSalesOverview(period),
    staleTime: ANALYTICS_STALE_MS,
    placeholderData: keepPreviousData,
  });
}

export function useClientInsightsListQuery(params: analyticsApi.ClientInsightsParams) {
  return useQuery({
    queryKey: analyticsKeys.clients(params),
    queryFn: () => analyticsApi.listClientInsights(params),
    staleTime: ANALYTICS_STALE_MS,
    placeholderData: keepPreviousData,
  });
}

export function useItemPerformanceQuery(params: analyticsApi.ItemPerformanceParams) {
  return useQuery({
    queryKey: analyticsKeys.items(params),
    queryFn: () => analyticsApi.listItemPerformance(params),
    staleTime: ANALYTICS_STALE_MS,
    placeholderData: keepPreviousData,
  });
}

export function useExpiryAlertsQuery(params: analyticsApi.ExpiryAlertsParams) {
  return useQuery({
    queryKey: analyticsKeys.expiry(params),
    queryFn: () => analyticsApi.listExpiryAlerts(params),
    placeholderData: keepPreviousData,
  });
}
