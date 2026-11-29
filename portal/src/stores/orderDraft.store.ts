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

interface OrderDraftState {
  building: boolean;
  lines: Map<number, DraftLine>;
  notes: string;
  revising: RevisedOrder | null;
  idempotencyKey: string;
  start: () => void;
  startRevision: (order: Order) => void;
  setQuantity: (item: Item, quantity: number) => void;
  setNotes: (notes: string) => void;
  clear: () => void;
}

const emptyDraft = () => ({
  building: false,
  lines: new Map<number, DraftLine>(),
  notes: "",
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
      notes: order.notes ?? "",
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
  setNotes: (notes) => set({ notes }),
  clear: () => set(emptyDraft()),
}));
