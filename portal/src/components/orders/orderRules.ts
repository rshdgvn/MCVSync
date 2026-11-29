import type { Order, OrderStatus } from "../../types/order.ts";

export const ORDER_STATUSES: readonly OrderStatus[] = [
  "pending_approval",
  "needs_revision",
  "processing",
  "ready_for_delivery",
  "delivered",
  "completed",
  "cancelled",
];

export type TimelineState = "done" | "current" | "upcoming";

export interface TimelineStep {
  status: OrderStatus | "cancellation_requested";
  state: TimelineState;
  date: string | null;
}

const PROGRESS: readonly OrderStatus[] = ["pending_approval", "processing", "ready_for_delivery", "delivered", "completed"];

function reachedDate(order: Order, status: OrderStatus): string | null {
  switch (status) {
    case "pending_approval":
      return order.created_at;
    case "processing":
      return order.forwarded_at;
    case "ready_for_delivery":
      return order.ready_for_delivery_at;
    case "delivered":
      return order.delivery_date;
    case "completed":
      return order.completed_at;
    case "cancelled":
      return order.cancelled_at;
    default:
      return null;
  }
}

export function timelineFor(order: Order): TimelineStep[] {
  if (order.order_status === "cancelled") {
    const reached = PROGRESS.filter((status) => reachedDate(order, status) !== null);
    const steps: TimelineStep[] = reached.map((status) => ({ status, state: "done", date: reachedDate(order, status) }));
    if (order.cancellation_requested_at) {
      steps.push({ status: "cancellation_requested", state: "done", date: order.cancellation_requested_at });
    }
    return [...steps, { status: "cancelled", state: "current", date: order.cancelled_at }];
  }

  const needsRevision = order.order_status === "needs_revision";
  const current = needsRevision ? 0 : PROGRESS.indexOf(order.order_status);
  const steps = PROGRESS.map((status, index): TimelineStep => {
    const finished = index < current || order.order_status === "completed";
    return {
      status: needsRevision && index === 0 ? "needs_revision" : status,
      state: finished ? "done" : index === current ? "current" : "upcoming",
      date: index <= current ? reachedDate(order, status) : null,
    };
  });

  if (order.cancellation_requested) {
    steps.splice(current + 1, 0, { status: "cancellation_requested", state: "current", date: order.cancellation_requested_at });
  }

  return steps;
}

export function orderAmount(order: Order): number | null {
  return order.forwarded_at !== null ? order.total : null;
}

export function hasPrices(order: Order): boolean {
  return (order.items ?? []).some((line) => line.unit_cost !== null);
}

export function canCancel(order: Order): boolean {
  return order.order_status === "pending_approval" || order.order_status === "needs_revision";
}

export function canRequestCancellation(order: Order): boolean {
  return (order.order_status === "processing" || order.order_status === "ready_for_delivery") && !order.cancellation_requested;
}

export function canRevise(order: Order): boolean {
  return order.order_status === "needs_revision";
}

export function canConfirmReceipt(order: Order): boolean {
  return order.order_status === "delivered";
}

export function canReportIssue(order: Order): boolean {
  return order.order_status === "delivered" && order.issue === null;
}

export function nextStep(order: Order): string | null {
  if (canRevise(order)) {
    return "Review our note and resubmit";
  }
  if (canConfirmReceipt(order)) {
    return order.issue ? "We're looking into your issue" : "Confirm you received it";
  }
  if (order.payment_status === "payment_due") {
    return "Payment to be settled";
  }
  return null;
}
