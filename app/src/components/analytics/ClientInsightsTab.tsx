import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Eye } from "lucide-react";
import { DataList, type DataListColumn } from "@/components/DataList";
import { FilterBar } from "@/components/FilterBar";
import { FilterTabs, type FilterTab } from "@/components/FilterTabs";
import { Pagination } from "@/components/Pagination";
import { StatusBadge } from "@/components/StatusBadge";
import { isOrderOverdue, orderFrequencyLabel } from "@/components/sales/clientRules";
import { useClientInsightsListQuery } from "@/hooks/useSalesAnalytics";
import { formatMoney, formatNumber } from "@/lib/format";
import type { ClientInsightRow, ClientInsightSort } from "@/types/salesAnalytics";

const SORT_TABS: FilterTab<ClientInsightSort>[] = [
  { value: "value", label: "Highest Value" },
  { value: "orders", label: "Most Orders" },
  { value: "overdue", label: "Most Overdue" },
];

const COLUMNS: DataListColumn<ClientInsightRow>[] = [
  {
    key: "name",
    header: "Client",
    mobile: "title",
    cell: (client) => (
      <span className="flex flex-col">
        <span className="font-medium">{client.name}</span>
        <span className="text-xs font-normal text-muted-foreground">{client.zone ?? "No zone"}</span>
      </span>
    ),
  },
  { key: "type", header: "Type", mobile: "badge", cell: (client) => <StatusBadge status={client.client_type} /> },
  {
    key: "orders",
    header: "Orders",
    align: "right",
    cell: (client) => <span className="font-mono">{formatNumber(client.order_count)}</span>,
  },
  {
    key: "value",
    header: "Lifetime Value",
    align: "right",
    cell: (client) => <span className="font-mono">{formatMoney(client.lifetime_value)}</span>,
  },
  { key: "frequency", header: "Order Frequency", cell: (client) => orderFrequencyLabel(client.average_order_interval_days) },
  {
    key: "since",
    header: "Since Last Order",
    cell: (client) =>
      client.days_since_last_order === null ? (
        "—"
      ) : (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {client.days_since_last_order} {client.days_since_last_order === 1 ? "day" : "days"}
          {isOrderOverdue(client) && <StatusBadge status="overdue_reorder" tone="warning" label="Overdue" />}
        </span>
      ),
  },
];

export function ClientInsightsTab() {
  const navigate = useNavigate();
  const [sort, setSort] = useState<ClientInsightSort>("value");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useClientInsightsListQuery({ page, sort, search: search || undefined });
  const open = (client: ClientInsightRow) =>
    void navigate({ to: "/sales/clients/$clientId", params: { clientId: String(client.client_id) } });

  return (
    <div className="flex flex-col gap-4">
      <FilterTabs
        ariaLabel="Sort clients"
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
        searchPlaceholder="Search by client…"
      />
      <DataList
        label="Client insights"
        columns={COLUMNS}
        rows={query.data?.data}
        rowKey={(client) => client.client_id}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        isRefreshing={query.isFetching && query.isPlaceholderData}
        empty={search ? { title: "No clients found", description: "Try a different name." } : { title: "No clients yet" }}
        onRowClick={open}
        rowActions={(client) => [{ label: "View Profile", icon: Eye, onClick: () => open(client) }]}
        footer={query.data && <Pagination meta={query.data.meta} onPageChange={setPage} />}
      />
    </div>
  );
}
