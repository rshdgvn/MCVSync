import { lazy, Suspense } from "react";
import { Link } from "@tanstack/react-router";
import { AgingChip } from "@/components/AgingChip";
import { RankList } from "@/components/analytics/RankList";
import { StatTrend } from "@/components/analytics/StatTrend";
import { durationLabel, percentTrend, pointTrend, sharePercent } from "@/components/analytics/analyticsRules";
import { DetailCard } from "@/components/DetailFields";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { RefreshingRegion } from "@/components/RefreshingRegion";
import { SegmentBar } from "@/components/SegmentBar";
import { StatCard, StatCardGrid, StatCardSkeleton } from "@/components/StatCard";
import { CLIENT_QUIET_DANGER_DAYS, CLIENT_QUIET_DAYS } from "@/components/sales/clientRules";
import { Skeleton } from "@/components/ui/skeleton";
import { useSalesOverviewQuery } from "@/hooks/useSalesAnalytics";
import { getErrorMessage } from "@/lib/errors";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import type { AnalyticsPeriod, SalesOverview, WeeklyVolume } from "@/types/salesAnalytics";

const OrdersTrendChart = lazy(() => import("@/components/analytics/OrdersTrendChart"));

interface OverviewTabProps {
  period: AnalyticsPeriod;
}

export function OverviewTab({ period }: OverviewTabProps) {
  const query = useSalesOverviewQuery(period);

  if (query.isPending) {
    return <OverviewSkeleton />;
  }

  if (!query.data) {
    return (
      <div className="border border-border bg-card">
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      </div>
    );
  }

  return (
    <RefreshingRegion isRefreshing={query.isFetching && query.isPlaceholderData}>
      <Overview overview={query.data} />
    </RefreshingRegion>
  );
}

function Overview({ overview }: { overview: SalesOverview }) {
  const { period, summary, sources } = overview;
  const comparedTo = `${formatDate(period.previous_from)} – ${formatDate(period.previous_to)}`;
  const orders = sources.portal + sources.manual;
  const topValue = overview.top_clients[0]?.order_value ?? 0;
  const topQuantity = overview.top_items[0]?.total_quantity ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground md:text-xs">
        {formatDate(period.from)} – {formatDate(period.to)}, compared with {comparedTo}
      </p>

      <StatCardGrid className="lg:grid-cols-4">
        <StatCard
          label="Total Orders"
          value={formatNumber(summary.orders.current)}
          sub={<StatTrend trend={percentTrend(summary.orders)} comparedTo={formatNumber(summary.orders.previous)} />}
        />
        <StatCard
          label="Total Value"
          numeric={false}
          value={<span className="font-mono tabular-nums">{formatMoney(summary.order_value.current)}</span>}
          sub={<StatTrend trend={percentTrend(summary.order_value)} comparedTo={formatMoney(summary.order_value.previous)} />}
        />
        <StatCard
          label="Avg. Fulfillment Time"
          value={durationLabel(summary.average_fulfillment_hours.current)}
          sub={
            <StatTrend
              trend={pointTrend(summary.average_fulfillment_hours, "hrs")}
              comparedTo={durationLabel(summary.average_fulfillment_hours.previous)}
            />
          }
        />
        <StatCard
          label="Discrepancy Rate"
          value={summary.discrepancy_rate.current === null ? "—" : `${summary.discrepancy_rate.current}%`}
          sub={
            <StatTrend
              trend={pointTrend(summary.discrepancy_rate, "pts")}
              comparedTo={summary.discrepancy_rate.previous === null ? "—" : `${summary.discrepancy_rate.previous}%`}
            />
          }
        />
      </StatCardGrid>
      <p className="text-xs text-muted-foreground">
        Value counts forwarded orders. Fulfillment runs from forwarding to the confirmed delivery. The discrepancy rate is the share of
        picked orders with a discrepancy.
      </p>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <section className="min-w-0 border border-border bg-card p-4" aria-label="Orders and value, last 8 weeks">
          <h2 className="mb-3 text-sm font-semibold text-foreground md:text-ui">Orders & Value, Last 8 Weeks</h2>
          <Suspense fallback={<Skeleton className="h-80 w-full" />}>
            <OrdersTrendChart weeks={overview.weekly} />
          </Suspense>
          <WeeklyTable weeks={overview.weekly} />
        </section>
        <DetailCard title="Portal vs Manual">
          {orders === 0 ? (
            <EmptyState title="No orders in this period" description="Portal and manual orders are compared here." />
          ) : (
            <>
              <SegmentBar
                label={`${sources.portal} portal and ${sources.manual} manual orders`}
                segments={[
                  { label: "Portal", value: sources.portal, tone: "info" },
                  { label: "Manual", value: sources.manual, tone: "neutral" },
                ]}
              />
              <p className="text-sm text-foreground-soft md:text-ui">
                <span className="font-semibold text-foreground">{sharePercent(sources.portal, orders)}%</span> of orders came through the
                portal.
              </p>
            </>
          )}
        </DetailCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <RankList
          title="Top Clients"
          emptyTitle="No forwarded orders yet"
          emptyDescription="Clients with the highest order value in this period appear here."
          rows={overview.top_clients.map((client) => ({
            key: client.client_id,
            label: <ClientLink id={client.client_id} name={client.name} />,
            detail: `${client.order_count} ${client.order_count === 1 ? "order" : "orders"}`,
            value: formatMoney(client.order_value),
            share: sharePercent(client.order_value, topValue),
          }))}
        />
        <RankList
          title="Top Items"
          emptyTitle="No forwarded orders yet"
          emptyDescription="Items ordered most in this period appear here."
          rows={overview.top_items.map((item) => ({
            key: item.item_id,
            label: item.name,
            detail: `${item.sku} · in ${item.order_count} ${item.order_count === 1 ? "order" : "orders"}`,
            value: formatNumber(item.total_quantity),
            share: sharePercent(item.total_quantity, topQuantity),
          }))}
        />
        <RankList
          title="Clients Going Quiet"
          emptyTitle="Nobody has gone quiet"
          emptyDescription="Clients with no order in 30 days or more appear here."
          rows={overview.quiet_clients.map((client) => ({
            key: client.client_id,
            label: <ClientLink id={client.client_id} name={client.name} />,
            detail: `Last order ${formatDate(client.last_order_at)}`,
            value: <AgingChip days={client.days_since_last_order} warnAt={CLIENT_QUIET_DAYS} dangerAt={CLIENT_QUIET_DANGER_DAYS} />,
          }))}
        />
      </div>
    </div>
  );
}

function ClientLink({ id, name }: { id: number; name: string }) {
  return (
    <Link to="/sales/clients/$clientId" params={{ clientId: String(id) }} className="text-primary-hover hover:underline">
      {name}
    </Link>
  );
}

function WeeklyTable({ weeks }: { weeks: WeeklyVolume[] }) {
  return (
    <details className="mt-3 text-sm md:text-xs">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium text-primary-hover md:min-h-0">View as table</summary>
      <table className="mt-2 w-full border-collapse" aria-label="Orders and value per week">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th scope="col" className="py-1.5 font-medium">Week of</th>
            <th scope="col" className="py-1.5 text-right font-medium">Orders</th>
            <th scope="col" className="py-1.5 text-right font-medium">Value</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week.week_start} className="border-b border-border-subtle last:border-0">
              <td className="py-1.5">{formatDate(week.week_start)}</td>
              <td className="py-1.5 text-right font-mono tabular-nums">{formatNumber(week.order_count)}</td>
              <td className="py-1.5 text-right font-mono tabular-nums">{formatMoney(week.order_value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function OverviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-4">
      <StatCardGrid className="lg:grid-cols-4">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </StatCardGrid>
      <Skeleton className="h-96 w-full" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    </div>
  );
}
