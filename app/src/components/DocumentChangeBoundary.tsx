import { useState, type ReactNode } from "react";
import { DocumentChangeNotice } from "@/components/DocumentChangeNotice";
import { DocumentNoticeContext } from "@/components/documentNotice";
import { Button } from "@/components/ui/button";
import { documentKey, useDocumentChangesStore, type DocumentKind } from "@/stores/documentChanges.store";

const NOUNS: Record<DocumentKind, string> = {
  order: "order",
  transfer: "transfer",
  purchase_order: "purchase order",
  payment: "payment",
  discrepancy: "discrepancy",
};

interface DocumentChangeBoundaryProps {
  kind: DocumentKind;
  id: number;
  verb?: "was updated" | "changed";
  dialogOnly?: boolean;
  children: ReactNode;
}

export function DocumentChangeBoundary({ kind, id, verb = "was updated", dialogOnly = false, children }: DocumentChangeBoundaryProps) {
  const key = documentKey(kind, id);
  const version = useDocumentChangesStore((state) => state.versions[key] ?? 0);
  const [seen, setSeen] = useState(version);
  const message = version === seen ? null : `This ${NOUNS[kind]} ${verb}. Review before continuing.`;

  return (
    <DocumentNoticeContext value={message}>
      {message && !dialogOnly && (
        <DocumentChangeNotice
          message={message}
          action={
            <Button variant="outline" size="sm" onClick={() => setSeen(version)}>
              Got It
            </Button>
          }
        />
      )}
      {children}
    </DocumentNoticeContext>
  );
}
