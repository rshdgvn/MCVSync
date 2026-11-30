import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cofKeys } from "@/hooks/useClientOrderForms";
import { cofFulfillmentKeys } from "@/hooks/useCofFulfillment";
import { logisticsKeys } from "@/hooks/useLogistics";
import { messageKeys } from "@/hooks/useIncomingMessages";
import { discrepancyEventKeys, orderKeys, paymentEventKeys, transferEventKeys } from "@/lib/realtime/documentChannelHandlers";
import type { QueryClient } from "@tanstack/react-query";
import { createInvalidationBatch } from "@/lib/realtime/invalidationBatch";
import { createCatchUp } from "@/lib/realtime/catchUp";
import { documentChannels } from "@/lib/realtime/documentChannels";
import { setSocketIdSource, socketHeaders } from "@/lib/realtime/socketId";
import { documentKey, useDocumentChangesStore } from "@/stores/documentChanges.store";
import type { Role, User } from "@/types/user";

const user = (role: Role | null) =>
  ({ id: 1, role, branch: { id: 7, name: "Apalit", code: "APALIT", address: "", is_main: true }, permissions: [] }) as unknown as User;
const names = (role: Role | null) => documentChannels(user(role), [7, 8]).map((channel) => channel.name);
const includes = (keys: readonly (readonly unknown[])[], key: readonly unknown[]) => keys.some((candidate) => JSON.stringify(candidate) === JSON.stringify(key));

describe("document channels", () => {
  it("joins only what each role may see", () => {
    assert.deepEqual(names("sales"), ["branch.7.orders"]);
    assert.deepEqual(names("logistics"), ["branch.7.orders"]);
    assert.deepEqual(names("purchasing"), ["branch.7.orders", "branch.7.purchasing"]);
    assert.deepEqual(names("accounting"), ["branch.7.orders", "payments"]);
    assert.deepEqual(names("admin"), ["branch.7.orders", "branch.8.orders", "branch.7.purchasing", "branch.8.purchasing", "payments"]);
    assert.deepEqual(names(null), []);
  });
});

describe("event invalidation", () => {
  it("refreshes an order's own detail, its lists, queues, Homes and badges", () => {
    const keys = orderKeys({ cof_id: 5, client_id: 2, status: "processing" });
    for (const key of [cofKeys.detail(5), cofKeys.lists(), cofKeys.followUps(), cofFulfillmentKeys.queues(), cofFulfillmentKeys.detail(5), logisticsKeys.all]) {
      assert.ok(includes(keys, key), JSON.stringify(key));
    }
    assert.ok(!includes(keys, cofKeys.all));
    assert.ok(!includes(keys, cofKeys.detail(6)));
  });

  it("refreshes the intake list only when an order enters it", () => {
    assert.ok(includes(orderKeys({ cof_id: 5, client_id: 2, status: "pending_approval" }), messageKeys.all));
    assert.ok(!includes(orderKeys({ cof_id: 5, client_id: 2, status: "delivered" }), messageKeys.all));
  });

  it("follows a discrepancy to its own document", () => {
    const keys = discrepancyEventKeys({ discrepancy_id: 1, reference_type: "transfer_request", reference_id: 9 });
    assert.ok(includes(keys, transferEventKeys({ transfer_id: 9 })[0]));
    assert.ok(includes(discrepancyEventKeys({ discrepancy_id: 1, reference_type: "client_order_form", reference_id: 9 }), cofKeys.detail(9)));
  });

  it("handles a payment without an order", () => {
    assert.equal(paymentEventKeys({ payment_id: 1, cof_id: null }).length, 1);
    assert.ok(includes(paymentEventKeys({ payment_id: 1, cof_id: 4 }), cofKeys.detail(4)));
  });
});

describe("document changes", () => {
  it("counts changes per document", () => {
    const { record } = useDocumentChangesStore.getState();
    record("order", 1);
    record("order", 1);
    record("transfer", 1);
    const { versions } = useDocumentChangesStore.getState();
    assert.equal(versions[documentKey("order", 1)], 2);
    assert.equal(versions[documentKey("transfer", 1)], 1);
    assert.equal(versions[documentKey("order", 2)], undefined);
  });
});

describe("batched invalidation", () => {
  it("refetches each query once for a burst of events", async () => {
    const refetched: string[] = [];
    const client = { invalidateQueries: (filters: { queryKey: readonly unknown[] }) => Promise.resolve(void refetched.push(JSON.stringify(filters.queryKey))) };
    const invalidate = createInvalidationBatch(client as unknown as QueryClient, 10);
    invalidate([cofKeys.lists(), cofKeys.detail(1)]);
    invalidate([cofKeys.lists(), cofKeys.detail(2)]);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.deepEqual(refetched.sort(), [cofKeys.detail(1), cofKeys.detail(2), cofKeys.lists()].map((key) => JSON.stringify(key)).sort());
    invalidate([cofKeys.lists()]);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(refetched.length, 4);
  });
});

describe("catching up", () => {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it("refetches once after every channel has joined, and again after they rejoin", async () => {
    let refetches = 0;
    const catchUp = createCatchUp(() => (refetches += 1), 10);
    catchUp.subscribed();
    catchUp.subscribed();
    await wait(30);
    assert.equal(refetches, 1);
    catchUp.subscribed();
    await wait(30);
    assert.equal(refetches, 2);
    catchUp.subscribed();
    catchUp.cancel();
    await wait(30);
    assert.equal(refetches, 2);
  });
});

describe("socket header", () => {
  it("names this tab's socket so it doesn't hear its own change", () => {
    assert.deepEqual(socketHeaders(), {});
    setSocketIdSource(() => "123.456");
    assert.deepEqual(socketHeaders(), { "X-Socket-ID": "123.456" });
    setSocketIdSource(null);
    assert.deepEqual(socketHeaders(), {});
  });
});
