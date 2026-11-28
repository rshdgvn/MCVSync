import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isOrderOverdue, orderFrequencyLabel } from "@/components/sales/clientRules";
import { billedAsPicked, shortCofLines } from "@/components/sales/cofRules";
import { findActiveKeys, NAVIGATION } from "@/config/navigation";
import type { CofLine } from "@/types/clientOrderForm";
import type { Item } from "@/types/inventory";

function line(quantity: number, picked: number, unitCost: number | null, discountPercent = 0): CofLine {
  return {
    id: quantity * 100 + picked,
    item: { id: 1, name: "Gloves" } as Item,
    quantity,
    quantity_picked: picked,
    unit_cost: unitCost,
    discount_percent: discountPercent,
    total: null,
    differs_from_request: false,
    differs_from_request_reason: null,
  };
}

describe("dispatch review", () => {
  it("lists only the lines Purchasing couldn't fully pick", () => {
    assert.equal(shortCofLines([line(10, 6, 100), line(5, 5, 50)]).length, 1);
  });

  it("bills what was picked at the line price and discount", () => {
    assert.equal(billedAsPicked([line(10, 6, 100, 5), line(5, 5, 50)]), 570 + 250);
  });
});

describe("client buying pattern", () => {
  it("describes how often a client orders", () => {
    assert.equal(orderFrequencyLabel(null), "Not enough orders yet");
    assert.equal(orderFrequencyLabel(0.4), "Every 1 day");
    assert.equal(orderFrequencyLabel(9.3), "Every 9 days");
  });

  it("flags a client once they are well past their usual reorder", () => {
    assert.equal(isOrderOverdue({ overdue_ratio: 1.6 }), true);
    assert.equal(isOrderOverdue({ overdue_ratio: 1.1 }), false);
    assert.equal(isOrderOverdue({ overdue_ratio: null }), false);
  });
});

describe("sales follow-up navigation", () => {
  it("highlights the right entry on client profiles and cancellation requests", () => {
    assert.deepEqual(findActiveKeys(NAVIGATION.sales, "/sales/clients/12"), { parentKey: "clients", childKey: "clients-all" });
    assert.deepEqual(findActiveKeys(NAVIGATION.sales, "/sales/cancellations"), { parentKey: "dispatch", childKey: "cancellations" });
  });
});
