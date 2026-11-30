import { create } from "zustand";

export type DocumentKind = "order" | "transfer" | "purchase_order" | "payment" | "discrepancy";

interface DocumentChangesState {
  versions: Record<string, number>;
  record: (kind: DocumentKind, id: number) => void;
}

export function documentKey(kind: DocumentKind, id: number): string {
  return `${kind}:${id}`;
}

export const useDocumentChangesStore = create<DocumentChangesState>()((set) => ({
  versions: {},
  record: (kind, id) =>
    set(({ versions }) => {
      const key = documentKey(kind, id);
      return { versions: { ...versions, [key]: (versions[key] ?? 0) + 1 } };
    }),
}));
