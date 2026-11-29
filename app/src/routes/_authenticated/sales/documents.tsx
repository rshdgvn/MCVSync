import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Eye, FileDown } from "lucide-react";
import { deliveryReceiptDocument } from "@/api/clientOrderForms";
import { DataList, type DataListColumn } from "@/components/DataList";
import { FilterBar } from "@/components/FilterBar";
import { FilterTabs, type FilterTab } from "@/components/FilterTabs";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { documentsFrom, type DocumentType, type SalesDocument } from "@/components/sales/documentRules";
import { StatusBadge } from "@/components/StatusBadge";
import { useCofsQuery } from "@/hooks/useClientOrderForms";
import { useDownloadDocumentMutation } from "@/hooks/useDocuments";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { formatDate } from "@/lib/format";
import { requireRole } from "@/lib/rbac";

type TypeFilter = DocumentType | "all";

const TABS: FilterTab<TypeFilter>[] = [
  { value: "all", label: "All Documents" },
  { value: "cof", label: "Client Order Forms" },
  { value: "dr", label: "Delivery Receipts" },
];

export const Route = createFileRoute("/_authenticated/sales/documents")({
  beforeLoad: requireRole("sales", "super_admin"),
  validateSearch: (search: Record<string, unknown>): { type?: DocumentType } => ({
    type: search.type === "cof" || search.type === "dr" ? search.type : undefined,
  }),
  component: DocumentsPage,
  errorComponent: RouteErrorFallback,
});

const COLUMNS: DataListColumn<SalesDocument>[] = [
  {
    key: "type",
    header: "Type",
    mobile: "badge",
    cell: (document) =>
      document.type === "dr" ? (
        <StatusBadge status="delivery_receipt" tone="info" label="Delivery Receipt" />
      ) : (
        <StatusBadge status="client_order_form" tone="neutral" label="Client Order Form" />
      ),
  },
  {
    key: "number",
    header: "Number",
    mobile: "title",
    cell: (document) => <span className="font-mono text-xs font-semibold text-primary-hover">{document.number}</span>,
  },
  { key: "client", header: "Client", mobile: "subtitle", cell: (document) => document.cof.client?.name },
  {
    key: "order",
    header: "Order",
    cell: (document) => <span className="font-mono text-xs">{document.cof.cof_number}</span>,
  },
  { key: "date", header: "Date", cell: (document) => formatDate(document.date) },
];

function DocumentsPage() {
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const download = useDownloadDocumentMutation();
  const type: TypeFilter = Route.useSearch().type ?? "all";
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useCofsQuery({ page, search: search || undefined, has_delivery_receipt: type === "dr" ? 1 : undefined });
  const documents = query.data && documentsFrom(query.data.data, type);
  const openCof = (document: SalesDocument) =>
    void navigate({ to: "/sales/cofs/$cofId", params: { cofId: String(document.cof.id) } });

  function downloadReceipt(document: SalesDocument) {
    const file = deliveryReceiptDocument(document.cof);
    if (file) {
      download.mutate(file);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Documents" description="Every Client Order Form and the Delivery Receipts issued for them." />

      <FilterTabs
        ariaLabel="Filter documents by type"
        tabs={TABS}
        value={type}
        onChange={(next) => {
          setPage(1);
          void navigate({ to: "/sales/documents", search: { type: next === "all" ? undefined : next } });
        }}
      />
      <FilterBar
        search={search}
        onSearchChange={(next) => {
          setSearch(next);
          setPage(1);
        }}
        searchPlaceholder="Search by COF#, DR# or client…"
      />
      <DataList
        label="Documents"
        columns={COLUMNS}
        rows={documents}
        rowKey={(document) => document.key}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        isRefreshing={query.isFetching && query.isPlaceholderData}
        empty={
          search
            ? { title: "No documents found", description: "Try a different number or client." }
            : type === "dr"
              ? { title: "No delivery receipts yet", description: "A receipt is issued when an order is ready for delivery." }
              : { title: "No documents yet", description: "Client Order Forms appear here as orders come in." }
        }
        onRowClick={(document) => (document.type === "dr" && isOnline ? downloadReceipt(document) : openCof(document))}
        rowActions={(document) => [
          ...(document.type === "dr"
            ? [
                {
                  label: "Download PDF",
                  icon: FileDown,
                  disabled: !isOnline || download.isPending,
                  onClick: () => downloadReceipt(document),
                },
              ]
            : []),
          { label: "View COF", icon: Eye, onClick: () => openCof(document) },
        ]}
        footer={query.data && <Pagination meta={query.data.meta} onPageChange={setPage} unit="orders" />}
      />
    </div>
  );
}
