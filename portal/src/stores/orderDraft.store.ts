import { create } from "zustand";
import { newIdempotencyKey } from "@/lib/offline/idempotencyKey";
import type { Item } from "@/types/inventory";
import type { Order } from "@/types/order";

export interface DraftLine {
  item: Item;
  quantity: number;
}

export interface RevisedOrder {
  id: number;
  orderNumber: string;
  reason: string | null;
}

export interface DraftDetails {
  deliveryDate: string;
  poNumber: string;
  notes: string;
}

interface OrderDraftState {
  building: boolean;
  lines: Map<number, DraftLine>;
  details: DraftDetails;
  revising: RevisedOrder | null;
  idempotencyKey: string;
  start: () => void;
  startRevision: (order: Order) => void;
  setQuantity: (item: Item, quantity: number) => void;
  setDetails: (details: Partial<DraftDetails>) => void;
  clear: () => void;
}

const emptyDraft = () => ({
  building: false,
  lines: new Map<number, DraftLine>(),
  details: { deliveryDate: "", poNumber: "", notes: "" },
  revising: null,
  idempotencyKey: newIdempotencyKey(),
});

export const useOrderDraftStore = create<OrderDraftState>()((set) => ({
  ...emptyDraft(),
  start: () => set({ ...emptyDraft(), building: true }),
  startRevision: (order) =>
    set({
      ...emptyDraft(),
      building: true,
      lines: new Map((order.items ?? []).map((line) => [line.item.id, { item: line.item, quantity: line.quantity }])),
      details: {
        deliveryDate: order.requested_delivery_date ?? "",
        poNumber: order.client_po_number ?? "",
        notes: order.notes ?? "",
      },
      revising: { id: order.id, orderNumber: order.order_number, reason: order.revision_reason },
    }),
  setQuantity: (item, quantity) =>
    set((state) => {
      const lines = new Map(state.lines);
      if (quantity <= 0) {
        lines.delete(item.id);
      } else {
        lines.set(item.id, { item, quantity });
      }
      return { lines };
    }),
  setDetails: (details) => set((state) => ({ details: { ...state.details, ...details } })),
  clear: () => set(emptyDraft()),
}));
