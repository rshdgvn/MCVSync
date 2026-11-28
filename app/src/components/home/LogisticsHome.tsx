import { Link } from "@tanstack/react-router";
import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { SectionTitle } from "@/components/SectionTitle";
import { StatCard, StatCardGrid, StatCardSkeleton } from "@/components/StatCard";
import { averageDeliveryLabel } from "@/components/logistics/deliveryRules";
import { ReadyOrderList } from "@/components/logistics/ReadyOrderList";
import { Button } from "@/components/ui/button";
import { useLogisticsSummaryQuery, useReadyOrdersQuery } from "@/hooks/useLogistics";
import { getErrorMessage } from "@/lib/errors";
import { formatNumber, toBusinessDate } from "@/lib/format";
import type { User } from "@/types/user";

const QUEUE_PREVIEW_SIZE = 5;

export function LogisticsHome({ user }: { user: User }) {
  const summary = useLogisticsSummaryQuery();
  const ready = useReadyOrdersQuery({ per_page: QUEUE_PREVIEW_SIZE });
  const today = toBusinessDate(new Date());
  const total = ready.data?.meta.total ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Logistics Home" description={`${user.branch?.name ?? "All branches"} · what's waiting to go out.`} />

      {summary.isError && !summary.data ? (
        <div className="border border-border bg-card">
          <ErrorState message={getErrorMessage(summary.error)} onRetry={() => void summary.refetch()} />
        </div>
      ) : (
        <StatCardGrid className="[&>:last-child]:col-span-2 md:[&>:last-child]:col-span-1">
          {summary.data ? (
            <>
              <StatCard
                label="Ready to Deliver"
                value={formatNumber(summary.data.ready_to_deliver)}
                sub="waiting to go out"
                link={{ to: "/logistics/ready-to-deliver" }}
              />
              <StatCard
                label="Delivered Today"
                value={formatNumber(summary.data.delivered_today)}
                sub="confirmed for today"
                link={{ to: "/logistics/delivery-history", search: { from: today, to: today } }}
              />
              <StatCard
                label="Avg. Delivery Time"
                value={averageDeliveryLabel(summary.data.average_delivery_hours_this_week)}
                sub={summary.data.average_delivery_hours_this_week === null ? "no deliveries confirmed this week" : "from ready to confirmed, this week"}
              />
            </>
          ) : (
            <>
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
            </>
          )}
        </StatCardGrid>
      )}

      <section aria-label="Next to deliver">
        <SectionTitle
          actions={
            total > QUEUE_PREVIEW_SIZE && (
              <Button variant="ghost" size="sm" render={<Link to="/logistics/ready-to-deliver" />}>
                View All {formatNumber(total)}
              </Button>
            )
          }
        >
          Next to Deliver
        </SectionTitle>
        <ReadyOrderList query={ready} />
      </section>
    </div>
  );
}
