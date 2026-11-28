import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AxiosError, type AxiosResponse } from "axios";
import { averageDeliveryLabel, dateRangeError, deliveryDateError, isAlreadyDelivered, telephoneLink } from "@/components/logistics/deliveryRules";
import { toBusinessDate } from "@/lib/format";

describe("delivery date", () => {
  it("uses the Manila calendar day whatever the device timezone", () => {
    assert.equal(toBusinessDate(new Date("2026-11-28T16:30:00Z")), "2026-11-29");
    assert.equal(toBusinessDate(new Date("2026-11-28T15:30:00Z")), "2026-11-28");
  });

  it("rejects missing, future and before-ready dates, and allows the ready day itself", () => {
    const readyAt = "2026-11-26T16:30:00Z";
    assert.match(deliveryDateError("", "2026-11-29", readyAt) ?? "", /Enter/);
    assert.match(deliveryDateError("2026-11-30", "2026-11-29", readyAt) ?? "", /future/);
    assert.match(deliveryDateError("2026-11-26", "2026-11-29", readyAt) ?? "", /before/);
    assert.equal(deliveryDateError("2026-11-27", "2026-11-29", readyAt), null);
    assert.equal(deliveryDateError("2026-11-29", "2026-11-29", null), null);
  });
});

describe("delivery display", () => {
  it("shows short averages in hours and long ones in days", () => {
    assert.equal(averageDeliveryLabel(null), "—");
    assert.equal(averageDeliveryLabel(0), "0.0 hrs");
    assert.equal(averageDeliveryLabel(5.25), "5.3 hrs");
    assert.equal(averageDeliveryLabel(57.6), "2.4 days");
  });

  it("rejects a reversed date range but not an open one", () => {
    assert.equal(dateRangeError("2026-11-02", undefined), null);
    assert.equal(dateRangeError("2026-11-02", "2026-11-02"), null);
    assert.ok(dateRangeError("2026-11-02", "2026-11-01"));
  });

  it("recognizes only a 409 as already delivered", () => {
    const failure = (status: number) => new AxiosError("x", undefined, undefined, undefined, { status } as AxiosResponse);
    assert.equal(isAlreadyDelivered(failure(409)), true);
    assert.equal(isAlreadyDelivered(failure(422)), false);
    assert.equal(isAlreadyDelivered(new Error("x")), false);
  });
});

describe("tap to call", () => {
  it("dials the first number however it is written", () => {
    assert.equal(telephoneLink("0917 555 0211"), "tel:09175550211");
    assert.equal(telephoneLink("+63 (917) 555-0211"), "tel:+639175550211");
    assert.equal(telephoneLink("0917 555 0211 / 0918 555 0212"), "tel:09175550211");
    assert.equal(telephoneLink("(045) 123-4567"), "tel:0451234567");
  });

  it("offers no link when there is nothing to dial", () => {
    assert.equal(telephoneLink(null), null);
    assert.equal(telephoneLink(""), null);
    assert.equal(telephoneLink("ask reception"), null);
  });
});
