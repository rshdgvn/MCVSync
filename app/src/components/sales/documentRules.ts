import { deliveryReceiptDocument } from "@/api/clientOrderForms";
import type { CofSummary } from "@/types/clientOrderForm";

export type DocumentType = "cof" | "dr";

export interface SalesDocument {
  key: string;
  type: DocumentType;
  number: string;
  date: string | null;
  cof: CofSummary;
}

function cofDocument(cof: CofSummary): SalesDocument {
  return { key: `cof-${cof.id}`, type: "cof", number: cof.cof_number, date: cof.created_at, cof };
}

function receiptDocument(cof: CofSummary): SalesDocument[] {
  return cof.dr_number && deliveryReceiptDocument(cof)
    ? [{ key: `dr-${cof.id}`, type: "dr", number: cof.dr_number, date: cof.ready_for_delivery_at, cof }]
    : [];
}

export function documentsFrom(cofs: CofSummary[], type: DocumentType | "all"): SalesDocument[] {
  return cofs.flatMap((cof) => [...(type === "dr" ? [] : [cofDocument(cof)]), ...(type === "cof" ? [] : receiptDocument(cof))]);
}
