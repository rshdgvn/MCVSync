import { useState } from "react";
import { StatTrend } from "@/components/analytics/StatTrend";
import { percentTrend } from "@/components/analytics/analyticsRules";
import { DataList, type DataListColumn } from "@/components/DataList";
import { FilterBar } from "@/components/FilterBar";
import { FilterTabs, type FilterTab } from "@/components/FilterTabs";
import { Pagination } from "@/components/Pagination";
import { useItemPerformanceQuery } from "@/hooks/useSalesAnalytics";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import type { AnalyticsPeriod, ItemPerformanceRow, ItemPerformanceSort } from "@/types/salesAnalytics";

const SORT_TABS: FilterTab<ItemPerformanceSort>[] = [
  { value: "best", label: "Best Sellers" },
  { value: "slow", label: "Slow Sellers" },
];

const COLUMNS: DataListColumn<ItemPerformanceRow>[] = [
  {
    key: "name",
    header: "Item",
    mobile: "title",
    cell: (item) => (
      <span className="flex flex-col">
        <span className="font-medium">{item.name}</span>
        <span className="font-mono text-xs font-normal text-muted-foreground">{item.sku}</span>
      </span>
    ),
  },
  { key: "category", header: "Category", cell: (item) => item.category ?? "—" },
  {
    key: "quantity",
    header: "Qty Ordered",
    align: "right",
    cell: (item) => <span className="font-mono font-semibold">{formatNumber(item.quantity)}</span>,
  },
  {
    key: "trend",
    header: "Prior Period",
    cell: (item) => (
      <span className="text-xs text-muted-foreground">
        {item.previous_quantity === 0 ? (
          "None ordered"
        ) : (
          <StatTrend
            trend={percentTrend({ current: item.quantity, previous: item.previous_quantity })}
            comparedTo={formatNumber(item.previous_quantity)}
          />
        )}
      </span>
    ),
  },
  { key: "orders", header: "Orders", align: "right", cell: (item) => <span className="font-mono">{formatNumber(item.order_count)}</span> },
  { key: "value", header: "Value", align: "right", cell: (item) => <span className="font-mono">{formatMoney(item.order_value)}</span> },
  {
    key: "last",
    header: "Last Ordered",
    cell: (item) => (item.last_ordered_at ? formatDate(item.last_ordered_at) : "Never ordered"),
  },
];

interface ItemPerformanceTabProps {
  period: AnalyticsPeriod;
}

export function ItemPerformanceTab({ period }: ItemPerformanceTabProps) {
  const [sort, setSort] = useState<ItemPerformanceSort>("best");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useItemPerformanceQuery({ page, period, sort, search: search || undefined });

  return (
    <div className="flex flex-col gap-4">
      <FilterTabs
        ariaLabel="Sort items"
        tabs={SORT_TABS}
        value={sort}
        onChange={(next) => {
          setSort(next);
          setPage(1);
        }}
      />
      <FilterBar
        search={search}
        onSearchChange={(next) => {
          setSearch(next);
          setPage(1);
        }}
        searchPlaceholder="Search by item or SKU…"
      />
      <DataList
        label="Item performance"
        columns={COLUMNS}
        rows={query.data?.data}
        rowKey={(item) => item.item_id}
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
