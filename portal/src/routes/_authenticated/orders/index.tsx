import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, ShoppingCart } from "lucide-react";
import { DataList, type DataListColumn } from "@/components/DataList";
import { FilterTabs, type FilterTab } from "@/components/FilterTabs";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { StatusBadge } from "@/components/StatusBadge";
import { PaymentBadge } from "@/components/orders/OrderBadges";
import { ORDER_STATUSES, nextStep, orderAmount } from "@/components/orders/orderRules";
import { Button } from "@/components/ui/button";
import { orderQueryOptions, useOrdersQuery } from "@/hooks/useOrders";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { statusInfo } from "@/lib/status";
import { useOrderDraftStore } from "@/stores/orderDraft.store";
import type { Order, OrderStatus } from "@/types/order";

type StatusTab = OrderStatus | "all";

interface OrdersSearch {
  status?: OrderStatus;
  page?: number;
}

export const Route = createFileRoute("/_authenticated/orders/")({
  validateSearch: (search: Record<string, unknown>): OrdersSearch => {
    const page = Number(search.page);
    return {
      status: ORDER_STATUSES.find((status) => status === search.status),
      page: Number.isInteger(page) && page > 1 ? page : undefined,
    };
  },
  component: OrdersPage,
  errorComponent: RouteErrorFallback,
});

const COLUMNS: DataListColumn<Order>[] = [
  {
    key: "order_number",
    header: "Order #",
    mobile: "title",
    cell: (order) => <span className="font-mono text-sm font-semibold text-primary-hover md:text-xs">{order.order_number}</span>,
  },
  { key: "status", header: "Status", mobile: "badge", cell: (order) => <StatusBadge status={order.order_status} /> },
  {
    key: "next",
    header: "Next Step",
    mobile: "subtitle",
    cell: (order) =>
      order.cancellation_requested ? (
        <StatusBadge status="cancellation_requested" />
      ) : (
        <span className="text-foreground-soft">{nextStep(order)}</span>
      ),
  },
  { key: "date", header: "Ordered", cell: (order) => formatDate(order.created_at) },
  { key: "items", header: "Items", align: "right", cell: (order) => <span className="font-mono">{formatNumber(order.items_count)}</span> },
  { key: "total", header: "Total", align: "right", cell: (order) => <span className="font-mono">{formatMoney(orderAmount(order))}</span> },
  { key: "payment", header: "Payment", cell: (order) => (order.payment_status ? <PaymentBadge order={order} /> : "—") },
];

function OrdersPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { status, page = 1 } = Route.useSearch();
  const query = useOrdersQuery({ page, status });
  const building = useOrderDraftStore((state) => state.building);
  const startOrder = useOrderDraftStore((state) => state.start);
  const openOrder = (order: Order) => void navigate({ to: "/orders/$orderId", params: { orderId: String(order.id) } });
  const show = (search: OrdersSearch) => void navigate({ to: "/orders", search });

  function openCatalog() {
    if (!building) {
      startOrder();
    }
    void navigate({ to: "/items" });
  }

  const tabs: FilterTab<StatusTab>[] = [
    { value: "all", label: "All Orders", count: query.data?.counts.all },
    ...ORDER_STATUSES.map((value) => ({ value, label: statusInfo(value).label, count: query.data?.counts[value] })),
  ];

  const newOrder = (
    <Button onClick={openCatalog}>
      <ShoppingCart />
      New Order
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Orders" description="Follow every order from approval to delivery and payment." primaryAction={newOrder} />

      <FilterTabs
        ariaLabel="Filter orders by status"
        value={status ?? "all"}
        onChange={(next) => show({ status: next === "all" ? undefined : next })}
        tabs={tabs}
      />

      <DataList
        label="Orders"
        columns={COLUMNS}
        rows={query.data?.data}
        rowKey={(order) => order.id}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        isRefreshing={query.isFetching && query.isPlaceholderData}
        empty={
          status
            ? { title: `No ${statusInfo(status).label.toLowerCase()} orders`, description: "Choose another status to see your other orders." }
            : { title: "No orders yet", description: "Build your first order from the item catalog.", action: newOrder }
        }
        onRowClick={openOrder}
        onRowIntent={(order) => void queryClient.prefetchQuery(orderQueryOptions(order.id))}
        rowActions={(order) => [{ label: "View Order", icon: Eye, onClick: () => openOrder(order) }]}
        footer={query.data && <Pagination meta={query.data.meta} onPageChange={(next) => show({ status, page: next > 1 ? next : undefined })} />}
      />
    </div>
  );
}
