import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { barHeights, durationLabel, percentTrend, pointTrend, sharePercent } from "@/components/analytics/analyticsRules";
import { documentsFrom } from "@/components/sales/documentRules";
import type { CofSummary } from "@/types/clientOrderForm";

describe("analytics trends", () => {
  it("compares with the prior period and never divides by zero", () => {
    assert.deepEqual(percentTrend({ current: 15, previous: 10 }), { direction: "up", text: "50%", good: true });
    assert.deepEqual(percentTrend({ current: 5, previous: 10 }), { direction: "down", text: "50%", good: false });
    assert.deepEqual(percentTrend({ current: 10, previous: 10 }), { direction: "flat", text: "0%", good: null });
    assert.equal(percentTrend({ current: 10, previous: 0 }), null);
  });

  it("treats shorter times and fewer discrepancies as good", () => {
    assert.deepEqual(pointTrend({ current: 18, previous: 20.5 }, "hrs"), { direction: "down", text: "2.5 hrs", good: true });
    assert.deepEqual(pointTrend({ current: 12.3, previous: 10 }, "pts"), { direction: "up", text: "2.3 pts", good: false });
    assert.equal(pointTrend({ current: null, previous: 10 }, "hrs"), null);
  });

  it("labels durations and shares", () => {
    assert.equal(durationLabel(null), "—");
    assert.equal(durationLabel(18.5), "18.5 hrs");
    assert.equal(durationLabel(60), "2.5 days");
    assert.equal(sharePercent(1, 3), 33);
    assert.equal(sharePercent(0, 0), 0);
  });

  it("scales bars to the largest order", () => {
    assert.deepEqual(barHeights([50, 100, 0]), [50, 100, 0]);
    assert.deepEqual(barHeights([0, 0]), [0, 0]);
    assert.deepEqual(barHeights([]), []);
  });
});

describe("sales documents", () => {
  const cof = (overrides: Partial<CofSummary>) =>
    ({ id: 1, cof_number: "COF-0001", dr_number: null, order_status: "processing", created_at: "2026-11-01", ready_for_delivery_at: null, ...overrides }) as CofSummary;
  const delivered = cof({ id: 2, cof_number: "COF-0002", dr_number: "DR-0001", order_status: "delivered" });
  const numbers = (type: "all" | "cof" | "dr") => documentsFrom([cof({}), delivered], type).map((document) => document.number);

  it("lists an order's COF and, once issued, its receipt", () => {
    assert.deepEqual(numbers("all"), ["COF-0001", "COF-0002", "DR-0001"]);
    assert.deepEqual(numbers("cof"), ["COF-0001", "COF-0002"]);
    assert.deepEqual(numbers("dr"), ["DR-0001"]);
  });

  it("never offers a receipt that can't be printed", () => {
    assert.deepEqual(documentsFrom([cof({ dr_number: "DR-0009", order_status: "cancelled" })], "dr"), []);
  });
});
