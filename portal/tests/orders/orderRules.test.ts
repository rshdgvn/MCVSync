import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ORDER_STATUSES,
  canCancel,
  canConfirmReceipt,
  canReportIssue,
  canRequestCancellation,
  canRevise,
  nextStep,
  orderAmount,
  timelineFor,
} from "../../src/components/orders/orderRules.ts";
import type { Order, OrderStatus } from "../../src/types/order.ts";

function orderIn(status: OrderStatus, overrides: Partial<Order> = {}): Order {
  return {
    id: 1,
    order_number: "COF-0001",
    delivery_receipt_number: null,
    order_status: status,
    payment_status: null,
    payment_due_date: null,
    cancellation_requested: false,
    cancellation_requested_at: null,
    forwarded_at: null,
    ready_for_delivery_at: null,
    completed_at: null,
    cancelled_at: null,
    revision_reason: null,
    terms: null,
    request_delivery_date: null,
    requested_delivery_date: null,
    client_po_number: null,
    notes: null,
    delivery_date: null,
    received_by: null,
    issue: null,
    total: 0,
    created_at: "2026-11-01T02:00:00Z",
    ...overrides,
  };
}

const allowedIn = (rule: (order: Order) => boolean) => ORDER_STATUSES.filter((status) => rule(orderIn(status)));

describe("order actions", () => {
  it("match what the server allows in each status", () => {
    assert.deepEqual(allowedIn(canCancel), ["pending_approval", "needs_revision"]);
    assert.deepEqual(allowedIn(canRequestCancellation), ["processing", "ready_for_delivery"]);
    assert.deepEqual(allowedIn(canRevise), ["needs_revision"]);
    assert.deepEqual(allowedIn(canConfirmReceipt), ["delivered"]);
    assert.deepEqual(allowedIn(canReportIssue), ["delivered"]);
  });

  it("do not ask for a second cancellation or a second issue", () => {
    const issue = { description: "Torn box", reported_at: "2026-11-05T02:00:00Z" };
    assert.equal(canRequestCancellation(orderIn("processing", { cancellation_requested: true })), false);
    assert.equal(canReportIssue(orderIn("delivered", { issue })), false);
    assert.equal(canConfirmReceipt(orderIn("delivered", { issue })), true);
  });
});

describe("order amount", () => {
  it("stays hidden until the order is approved and after it is cancelled", () => {
    assert.equal(orderAmount(orderIn("pending_approval")), null);
    assert.equal(orderAmount(orderIn("processing", { forwarded_at: "2026-11-02T02:00:00Z", total: 500 })), 500);
    assert.equal(orderAmount(orderIn("cancelled", { forwarded_at: "2026-11-02T02:00:00Z", total: null })), null);
  });
});

describe("timeline", () => {
  const states = (order: Order) => timelineFor(order).map((step) => `${step.status}:${step.state}`);

  it("marks the current step and completes the earlier ones", () => {
    assert.deepEqual(states(orderIn("ready_for_delivery")), [
      "pending_approval:done",
      "processing:done",
      "ready_for_delivery:current",
      "delivered:upcoming",
      "completed:upcoming",
    ]);
  });

  it("finishes every step once completed", () => {
    assert.ok(timelineFor(orderIn("completed")).every((step) => step.state === "done"));
  });

  it("starts with the revision when one is needed", () => {
    assert.equal(states(orderIn("needs_revision"))[0], "needs_revision:current");
  });

  it("shows a requested cancellation after the current step", () => {
    assert.deepEqual(states(orderIn("processing", { cancellation_requested: true })).slice(1, 4), [
      "processing:current",
      "cancellation_requested:current",
      "ready_for_delivery:upcoming",
    ]);
  });

  it("ends a cancelled order after the steps it reached", () => {
    const order = orderIn("cancelled", { forwarded_at: "2026-11-02T02:00:00Z", cancellation_requested_at: "2026-11-03T02:00:00Z" });
    assert.deepEqual(states(order), ["pending_approval:done", "processing:done", "cancellation_requested:done", "cancelled:current"]);
  });

  it("dates the outcome", () => {
    const at = "2026-11-09T02:00:00Z";
    assert.equal(timelineFor(orderIn("completed", { completed_at: at })).at(-1)?.date, at);
    assert.equal(timelineFor(orderIn("cancelled", { cancelled_at: at })).at(-1)?.date, at);
  });
});

describe("next step", () => {
  it("names only what the client has to do", () => {
    assert.equal(nextStep(orderIn("processing")), null);
    assert.equal(nextStep(orderIn("needs_revision")), "Review our note and resubmit");
    assert.equal(nextStep(orderIn("delivered")), "Confirm you received it");
    assert.equal(nextStep(orderIn("completed", { payment_status: "payment_due" })), "Payment to be settled");
    assert.equal(nextStep(orderIn("completed", { payment_status: "paid" })), null);
  });
});
