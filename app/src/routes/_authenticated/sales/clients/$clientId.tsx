import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Eye, FilePlus2, Percent } from "lucide-react";
import { DataList, type DataListColumn } from "@/components/DataList";
import { DetailCard, DetailField } from "@/components/DetailFields";
import { DetailHeader } from "@/components/DetailHeader";
import { DetailLoadError } from "@/components/DetailLoadError";
import { OrderPatternChart } from "@/components/analytics/OrderPatternChart";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { MicroLabel } from "@/components/MicroLabel";
import { Pagination } from "@/components/Pagination";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { SectionTitle } from "@/components/SectionTitle";
import { StatCard, StatCardGrid, StatCardSkeleton } from "@/components/StatCard";
import { StatusBadge } from "@/components/StatusBadge";
import { isOrderOverdue, orderFrequencyLabel } from "@/components/sales/clientRules";
import { COF_PERMISSIONS, hasPermission } from "@/components/sales/cofRules";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMeQuery } from "@/hooks/useAuth";
import { useClientInsightsQuery, useClientOrdersQuery, useClientQuery, useDiscountsQuery } from "@/hooks/useClients";
import { getErrorMessage } from "@/lib/errors";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { requireRole } from "@/lib/rbac";
import type { ClientInsights, StandingDiscount } from "@/types/client";
import type { ClientProfile, CofSummary } from "@/types/clientOrderForm";

const DISCOUNT_PREVIEW_SIZE = 50;

export const Route = createFileRoute("/_authenticated/sales/clients/$clientId")({
  beforeLoad: requireRole("sales", "super_admin"),
  component: ClientProfileRoute,
  errorComponent: RouteErrorFallback,
});

function ClientProfileRoute() {
  const clientId = Number(Route.useParams().clientId);
  const query = useClientQuery(clientId);

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-8 w-48" />
        <StatCardGrid>
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </StatCardGrid>
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <DetailLoadError error={query.error} onRetry={() => void query.refetch()} backTo="/sales/clients" backLabel="Clients" entityLabel="Client" />
    );
  }

  return <ClientProfileView key={clientId} client={query.data} />;
}

const ORDER_COLUMNS: DataListColumn<CofSummary>[] = [
  { key: "date", header: "Date", mobile: "meta", cell: (cof) => formatDate(cof.created_at) },
  {
    key: "cof_number",
    header: "COF #",
    mobile: "title",
    cell: (cof) => <span className="font-mono text-xs font-semibold text-primary-hover">{cof.cof_number}</span>,
  },
  { key: "status", header: "Status", mobile: "badge", cell: (cof) => <StatusBadge status={cof.order_status} /> },
  { key: "items", header: "Items", align: "right", cell: (cof) => <span className="font-mono">{formatNumber(cof.items_count ?? 0)}</span> },
  {
    key: "total",
    header: "Total",
    align: "right",
    mobile: "subtitle",
    cell: (cof) => <span className="font-mono">{cof.order_status === "pending_approval" ? "—" : formatMoney(cof.total)}</span>,
  },
];

const DISCOUNT_COLUMNS: DataListColumn<StandingDiscount>[] = [
  {
    key: "item",
    header: "Item",
    mobile: "title",
    cell: (discount) => (
      <span className="flex flex-col">
        <span className="font-medium">{discount.item?.name}</span>
        <span className="font-mono text-xs text-muted-foreground">{discount.item?.sku}</span>
      </span>
    ),
  },
  {
    key: "percent",
    header: "Discount",
    align: "right",
    mobile: "badge",
    cell: (discount) => <span className="font-mono font-semibold">{discount.discount_percent}%</span>,
  },
  { key: "updated", header: "Last Updated", mobile: "meta", cell: (discount) => formatDate(discount.created_at) },
];

function ClientProfileView({ client }: { client: ClientProfile }) {
  const navigate = useNavigate();
  const user = useMeQuery().data;
  const insights = useClientInsightsQuery(client.id);
  const [ordersPage, setOrdersPage] = useState(1);
  const orders = useClientOrdersQuery(client.id, ordersPage);
  const discounts = useDiscountsQuery({ client_id: client.id, per_page: DISCOUNT_PREVIEW_SIZE });
  const canCreateCof = hasPermission(user, COF_PERMISSIONS.create);

  return (
    <div className="flex flex-col gap-5">
      <DetailHeader
        backTo="/sales/clients"
        backLabel="Clients"
        eyebrow="Client Profile"
        title={client.name}
        meta={
          <>
            <StatusBadge status={client.client_type} />
            {client.zone && <span>{client.zone.name}</span>}
            {client.created_at && <span>Client since {formatDate(client.created_at)}</span>}
          </>
        }
        primaryAction={
          canCreateCof && (
            <Button render={<Link to="/sales/cofs/new" search={{ client_id: client.id }} />}>
              <FilePlus2 />
              New COF for this Client
            </Button>
          )
        }
      />

      <InsightCards insights={insights.data} isPending={insights.isPending} />

      <div className="grid gap-4 md:grid-cols-[minmax(16rem,22rem)_1fr]">
        <DetailCard title="Contact">
          <DetailField label="Login Email">{client.email}</DetailField>
          <DetailField label="Contact #">{client.contact}</DetailField>
          <DetailField label="Delivery Address">{client.address}</DetailField>
          {client.branch && <DetailField label="Branch">{client.branch.name}</DetailField>}
        </DetailCard>
        <DetailCard title="Most Frequently Ordered">
          {insights.isPending ? (
            <Skeleton className="h-32 w-full" />
          ) : insights.data && insights.data.top_items.length > 0 ? (
            <>
              <ul className="flex flex-col divide-y divide-border-subtle">
                {insights.data.top_items.map((item) => (
                  <li key={item.item_id} className="flex items-baseline justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium md:text-ui">{item.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
                    </span>
                    <span className="shrink-0 text-right text-xs text-foreground-soft">
                      in {item.order_count} of {insights.data?.order_count} orders
                      <span className="block font-mono">{formatNumber(item.total_quantity)} total</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">Strong reorder candidates when you next talk to this client.</p>
            </>
          ) : (
            <EmptyState title="No orders yet" description="Items this client orders most will appear here." />
          )}
        </DetailCard>
      </div>

      <section aria-label="Order pattern" className="border border-border bg-card p-4">
        <MicroLabel className="mb-3">Order Pattern</MicroLabel>
        {insights.isPending ? (
          <Skeleton className="h-40 w-full" />
        ) : insights.data ? (
          <OrderPatternChart pattern={insights.data.order_pattern} />
        ) : (
          <ErrorState message={getErrorMessage(insights.error)} onRetry={() => void insights.refetch()} />
        )}
      </section>

      <div>
        <SectionTitle
          actions={
            <Button variant="ghost" size="sm" render={<Link to="/sales/discounts" search={{ client_id: client.id }} />}>
              <Percent />
              Manage Discounts
            </Button>
          }
        >
          Standing Discounts
        </SectionTitle>
        <DataList
          label="Standing discounts"
          columns={DISCOUNT_COLUMNS}
          rows={discounts.data?.data}
          rowKey={(discount) => discount.id}
          isPending={discounts.isPending}
          error={discounts.error}
          onRetry={() => void discounts.refetch()}
          empty={{ title: "No standing discounts", description: "Discounts set for this client prefill on every COF." }}
        />
      </div>

      <div>
        <SectionTitle>Order History</SectionTitle>
        <DataList
          label="Order history"
          columns={ORDER_COLUMNS}
          rows={orders.data?.data}
          rowKey={(cof) => cof.id}
          isPending={orders.isPending}
          error={orders.error}
          onRetry={() => void orders.refetch()}
          isRefreshing={orders.isFetching && orders.isPlaceholderData}
          empty={{ title: "No orders yet", description: "Orders from the portal or logged messages appear here." }}
          onRowClick={(cof) => void navigate({ to: "/sales/cofs/$cofId", params: { cofId: String(cof.id) } })}
          rowActions={(cof) => [
            { label: "View COF", icon: Eye, onClick: () => void navigate({ to: "/sales/cofs/$cofId", params: { cofId: String(cof.id) } }) },
          ]}
          footer={orders.data && <Pagination meta={orders.data.meta} onPageChange={setOrdersPage} />}
        />
      </div>
    </div>
  );
}

function InsightCards({ insights, isPending }: { insights: ClientInsights | undefined; isPending: boolean }) {
  if (isPending || !insights) {
    return (
      <StatCardGrid className="lg:grid-cols-5">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </StatCardGrid>
    );
  }

  const overdue = isOrderOverdue(insights);

  return (
    <StatCardGrid className="lg:grid-cols-5">
      <StatCard label="Total Orders" value={formatNumber(insights.order_count)} sub="not counting cancelled" />
      <StatCard label="Lifetime Value" value={formatMoney(insights.lifetime_value)} sub="delivered and completed" />
      <StatCard label="Order Frequency" numeric={false} value={orderFrequencyLabel(insights.average_order_interval_days)} />
      <StatCard
        label="Days Since Last Order"
        value={insights.days_since_last_order === null ? "—" : formatNumber(insights.days_since_last_order)}
        sub={overdue ? <span className="font-semibold text-warning">Overdue for their usual reorder</span> : "Within their usual pattern"}
      />
      <StatCard label="Last Order" numeric={false} value={insights.last_order_at ? formatDate(insights.last_order_at) : "None yet"} />
    </StatCardGrid>
  );
}
