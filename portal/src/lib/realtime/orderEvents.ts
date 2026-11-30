import { orderKeys } from "@/hooks/useOrders";
import { queryClient } from "@/lib/queryClient";
import { createInvalidationBatch } from "@/lib/realtime/invalidationBatch";
import { useDocumentChangesStore } from "@/stores/documentChanges.store";

export interface OrderChangedEvent {
  cof_id: number;
}

const invalidate = createInvalidationBatch(queryClient);

export function handleOrderChanged(event: OrderChangedEvent): void {
  useDocumentChangesStore.getState().record("order", event.cof_id);
  invalidate([orderKeys.detail(event.cof_id), orderKeys.lists()]);
}

export function refetchOrders(): void {
  invalidate([orderKeys.all]);
}
