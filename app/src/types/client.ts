import type { ClientProfile, ClientZone, CofSummary, IncomingMessage } from "@/types/clientOrderForm";
import type { Item } from "@/types/inventory";

export type ClientType = ClientProfile["client_type"];

export interface ClientTopItem {
  item_id: number;
  name: string;
  sku: string;
  order_count: number;
  total_quantity: number;
}

export interface OrderPatternEntry {
  cof_id: number;
  cof_number: string;
  ordered_at: string;
  order_value: number;
  size: "usual" | "large" | "small";
}

export interface OrderPattern {
  average_value: number | null;
  orders: OrderPatternEntry[];
}

export interface ClientInsights {
  top_items: ClientTopItem[];
  order_count: number;
  lifetime_value: number;
  average_order_interval_days: number | null;
  days_since_last_order: number | null;
  last_order_at: string | null;
  overdue_ratio: number | null;
  order_pattern: OrderPattern;
}

export interface StandingDiscount {
  id: number;
  client?: ClientProfile;
  item?: Item;
  discount_percent: number;
  set_by?: string | null;
  created_at: string | null;
}

export type Zone = ClientZone;

export interface HomeSection<T> {
  count: number;
  data: T[];
}

export interface SalesWeek {
  since: string;
  order_count: number;
  order_value: number;
  top_client: { client_id: number; name: string; order_value: number } | null;
}

export interface SalesHomeSummary {
  dispatch: HomeSection<CofSummary>;
  stale_messages: HomeSection<IncomingMessage>;
  awaiting_pricing: HomeSection<CofSummary>;
  cancellation_requests: HomeSection<CofSummary>;
  stale_revisions: HomeSection<CofSummary>;
  this_week: SalesWeek;
  thresholds: { stale_message_hours: number; stale_revision_days: number };
}
