import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { DataList, type DataListColumn } from "@/components/DataList";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { DaysLeftChip } from "@/components/sales/DaysLeftChip";
import { SuggestedDiscountButton } from "@/components/sales/SuggestedDiscountButton";
import { useExpiryAlertsQuery } from "@/hooks/useSalesAnalytics";
import { requireRole } from "@/lib/rbac";
import type { ExpiryAlert } from "@/types/salesAnalytics";

export const Route = createFileRoute("/_authenticated/sales/items-expiry")({
  beforeLoad: requireRole("sales", "super_admin"),
  component: NearExpiryItemsPage,
  errorComponent: RouteErrorFallback,
});

const COLUMNS: DataListColumn<ExpiryAlert>[] = [
  {
    key: "item",
    header: "Item",
    mobile: "title",
    cell: (alert) => (
      <span className="flex flex-col">
        <span className="font-medium">{alert.item.name}</span>
        <span className="font-mono text-xs font-normal text-muted-foreground">{alert.item.sku}</span>
      </span>
    ),
  },
  { key: "branch", header: "Branch", cell: (alert) => alert.branch.name },
  { key: "days", header: "Days Left", mobile: "badge", cell: (alert) => <DaysLeftChip days={alert.days_remaining} /> },
  {
    key: "suggested",
    header: "Suggested Discount",
    cell: (alert) => (
      <span className="font-mono font-semibold">
        {alert.suggested_discount_percent === null ? "—" : `${alert.suggested_discount_percent}%`}
      </span>
    ),
  },
  { key: "apply", header: "Discount", mobile: "subtitle", align: "right", cell: (alert) => <SuggestedDiscountButton alert={alert} /> },
];

function NearExpiryItemsPage() {
  const [page, setPage] = useState(1);
  const query = useExpiryAlertsQuery({ page });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Near-Expiry Items" description="Soonest first. Offer a discount to move them before they expire." />
      <DataList
        label="Near-expiry items"
        columns={COLUMNS}
        rows={query.data?.data}
        rowKey={(alert) => `${alert.item.id}-${alert.branch.id}-${alert.days_remaining}`}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        isRefreshing={query.isFetching && query.isPlaceholderData}
        empty={{ title: "Nothing near expiry", description: "Items close to their expiry date appear here." }}
        footer={query.data && <Pagination meta={query.data.meta} onPageChange={setPage} />}
      />
    </div>
  );
}
