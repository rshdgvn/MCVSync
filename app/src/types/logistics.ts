import type { CofStatus } from "@/types/clientOrderForm";

export interface IncomingOrder {
  id: number;
  cof_number: string;
  client_name: string;
  order_status: CofStatus;
  request_delivery_date: string | null;
}

export interface ReadyOrder {
  id: number;
  cof_number: string;
  dr_number: string | null;
  client_name: string;
  client_contact: string | null;
  delivery_address: string;
  order_total: number;
  ready_for_delivery_at: string | null;
  days_in_queue: number;
  is_aging: boolean;
  cancellation_requested: boolean;
  cancellation_requested_at: string | null;
}

export interface DeliveryRecord {
  id: number;
  cof_number: string;
  client_name: string;
  delivery_date: string;
  received_by: string;
  notes: string | null;
  confirmed_by: string | null;
}

export interface LogisticsSummary {
  ready_to_deliver: number;
  delivered_today: number;
  average_delivery_hours_this_week: number | null;
}
