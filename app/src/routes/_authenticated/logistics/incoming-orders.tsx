import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { DataList, type DataListColumn } from "@/components/DataList";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { StatusBadge } from "@/components/StatusBadge";
import { useIncomingOrdersQuery } from "@/hooks/useLogistics";
import { formatDate } from "@/lib/format";
import { requireRole } from "@/lib/rbac";
import type { IncomingOrder } from "@/types/logistics";

export const Route = createFileRoute("/_authenticated/logistics/incoming-orders")({
  beforeLoad: requireRole("logistics", "admin", "super_admin"),
  component: IncomingOrdersPage,
  errorComponent: RouteErrorFallback,
});

const COLUMNS: DataListColumn<IncomingOrder>[] = [
  {
    key: "cof_number",
    header: "COF #",
    mobile: "title",
    cell: (order) => <span className="font-mono text-sm font-semibold md:text-xs">{order.cof_number}</span>,
  },
  { key: "client", header: "Client", mobile: "subtitle", cell: (order) => order.client_name },
  { key: "status", header: "Order Status", mobile: "badge", cell: (order) => <StatusBadge status={order.order_status} /> },
  {
    key: "date",
    header: "Requested Delivery",
    mobile: "meta",
    cell: (order) => (order.request_delivery_date ? formatDate(order.request_delivery_date) : "No date set"),
  },
];

function IncomingOrdersPage() {
  const [page, setPage] = useState(1);
  const query = useIncomingOrdersQuery({ page });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Incoming Orders" description="Orders still being picked. They move to Ready to Deliver when they're released." />
      <DataList
        label="Incoming orders"
        columns={COLUMNS}
        rows={query.data?.data}
        rowKey={(order) => order.id}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        isRefreshing={query.isFetching && query.isPlaceholderData}
        empty={{ title: "Nothing on the way", description: "Orders Sales forwards to Purchasing appear here." }}
        footer={query.data && <Pagination meta={query.data.meta} onPageChange={setPage} />}
      />
    </div>
  );
}
