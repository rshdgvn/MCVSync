import type { ClientType } from "@/types/client";

export type AnalyticsPeriod = "this_month" | "last_30" | "last_90";

export type ClientInsightSort = "value" | "orders" | "overdue";

export type ItemPerformanceSort = "best" | "slow";

export interface Compared<T> {
  current: T;
  previous: T;
}

export interface WeeklyVolume {
  week_start: string;
  order_count: number;
  order_value: number;
}

export interface SalesOverview {
  period: { key: AnalyticsPeriod; from: string; to: string; previous_from: string; previous_to: string };
  summary: {
    orders: Compared<number>;
    order_value: Compared<number>;
    average_fulfillment_hours: Compared<number | null>;
    discrepancy_rate: Compared<number | null>;
  };
  weekly: WeeklyVolume[];
  sources: { portal: number; manual: number };
  top_clients: { client_id: number; name: string; order_count: number; order_value: number }[];
  top_items: { item_id: number; name: string; sku: string; total_quantity: number; order_count: number }[];
  quiet_clients: { client_id: number; name: string; last_order_at: string; days_since_last_order: number }[];
}

export interface ClientInsightRow {
  client_id: number;
  name: string;
  client_type: ClientType;
  zone: string | null;
  order_count: number;
  lifetime_value: number;
  average_order_interval_days: number | null;
  days_since_last_order: number | null;
  last_order_at: string | null;
  overdue_ratio: number | null;
}

export interface ItemPerformanceRow {
  item_id: number;
  name: string;
  sku: string;
  category: string | null;
  quantity: number;
  previous_quantity: number;
  order_count: number;
  order_value: number;
  last_ordered_at: string | null;
}

export interface ExpiryAlert {
  item: { id: number; name: string; sku: string };
  branch: { id: number; name: string };
  days_remaining: number;
  suggested_discount_percent: number | null;
}
