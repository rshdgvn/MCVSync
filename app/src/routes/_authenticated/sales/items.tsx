import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { DataList, type DataListColumn } from "@/components/DataList";
import { FilterBar } from "@/components/FilterBar";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { useSalesCatalogQuery } from "@/hooks/useClientOrderForms";
import { requireRole } from "@/lib/rbac";
import type { SalesItem } from "@/types/clientOrderForm";

export const Route = createFileRoute("/_authenticated/sales/items")({
  beforeLoad: requireRole("sales", "super_admin"),
  component: SalesItemsPage,
  errorComponent: RouteErrorFallback,
});

const COLUMNS: DataListColumn<SalesItem>[] = [
  { key: "name", header: "Item", mobile: "title", cell: (item) => <span className="font-medium">{item.name}</span> },
  { key: "sku", header: "SKU", mobile: "subtitle", cell: (item) => <span className="font-mono text-xs">{item.sku}</span> },
  { key: "category", header: "Category", cell: (item) => item.category?.name ?? "—" },
  { key: "unit", header: "Unit", cell: (item) => item.unit?.name ?? "—" },
];

function SalesItemsPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useSalesCatalogQuery({ page, search: search || undefined });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="All Items" description="Items clients can order. Purchasing handles stock and Accounting handles prices." />
      <FilterBar
        search={search}
        onSearchChange={(next) => {
          setSearch(next);
          setPage(1);
        }}
        searchPlaceholder="Search by item or SKU…"
      />
      <DataList
        label="Items"
        columns={COLUMNS}
        rows={query.data?.data}
        rowKey={(item) => item.id}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        isRefreshing={query.isFetching && query.isPlaceholderData}
        empty={search ? { title: "No items found", description: "Try a different name or SKU." } : { title: "No items yet" }}
        footer={query.data && <Pagination meta={query.data.meta} onPageChange={setPage} />}
      />
    </div>
  );
}
