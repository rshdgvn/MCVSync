import type { Item, Paginated } from "@/types/inventory";

export type OrderStatus =
  | "pending_approval"
  | "needs_revision"
  | "processing"
  | "ready_for_delivery"
  | "delivered"
  | "completed"
  | "cancelled";

export type PaymentStatus = "payment_due" | "paid";

export interface OrderLine {
  item: Item;
  quantity: number;
  unit_cost: number | null;
  discount_percent: number;
  total: number | null;
}

export interface OrderIssue {
  description: string;
  reported_at: string;
}

export interface Order {
  id: number;
  order_number: string;
  delivery_receipt_number: string | null;
  order_status: OrderStatus;
  payment_status: PaymentStatus | null;
  payment_due_date: string | null;
  cancellation_requested: boolean;
  cancellation_requested_at: string | null;
  forwarded_at: string | null;
  ready_for_delivery_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  revision_reason: string | null;
  terms: string | null;
  request_delivery_date: string | null;
  requested_delivery_date: string | null;
  client_po_number: string | null;
  notes: string | null;
  delivery_date: string | null;
  received_by: string | null;
  issue: OrderIssue | null;
  items?: OrderLine[];
  items_count?: number;
  total: number | null;
  created_at: string;
}

export type OrderCounts = Record<OrderStatus | "all", number>;

export interface OrderList extends Paginated<Order> {
  counts: OrderCounts;
}

export interface OrderPayload {
  items: { item_id: number; quantity: number }[];
  notes: string | null;
  request_delivery_date: string | null;
  client_po_number: string | null;
}
