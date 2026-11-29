import { Link } from "@tanstack/react-router";
import { barHeights, sharePercent } from "@/components/analytics/analyticsRules";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { OrderPattern, OrderPatternEntry } from "@/types/client";

interface OrderPatternChartProps {
  pattern: OrderPattern;
}

const SIZE_LABEL: Record<OrderPatternEntry["size"], string> = { large: "Unusually large", small: "Unusually small", usual: "Usual size" };

function describe(order: OrderPatternEntry): string {
  return `${order.cof_number}, ${formatDate(order.ordered_at)}: ${formatMoney(order.order_value)}, ${SIZE_LABEL[order.size].toLowerCase()}`;
}

export function OrderPatternChart({ pattern }: OrderPatternChartProps) {
  const { orders, average_value: average } = pattern;

  if (orders.length === 0 || average === null) {
    return <EmptyState title="No forwarded orders yet" description="The size of this client's orders over time appears here." />;
  }

  const heights = barHeights(orders.map((order) => order.order_value));
  const highest = Math.max(...orders.map((order) => order.order_value));
  const unusual = orders.filter((order) => order.size !== "usual").reverse();

  return (
    <div className="flex flex-col gap-3">
      <figure>
        <div className="relative h-32 border-b border-border">
          <ol aria-label="Recent order sizes, oldest first" className="flex h-full items-end gap-0.5">
            {orders.map((order, index) => (
              <li key={order.cof_id} title={describe(order)} className="flex h-full min-w-0 flex-1 items-end justify-center">
                <span className="sr-only">{describe(order)}</span>
                <span
                  aria-hidden="true"
                  className={cn("w-full max-w-6", order.size === "usual" ? "bg-primary" : "bg-warning")}
                  style={{ height: `max(2px, ${heights[index]}%)` }}
                />
              </li>
            ))}
          </ol>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-foreground-soft"
            style={{ bottom: `${sharePercent(average, highest)}%` }}
          />
        </div>
        <figcaption className="mt-1.5 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>{formatDate(orders[0].ordered_at)}</span>
          <span>
            Dashed line: average <span className="font-mono font-semibold text-foreground">{formatMoney(average)}</span>
          </span>
          <span>{formatDate(orders[orders.length - 1].ordered_at)}</span>
        </figcaption>
      </figure>
      {unusual.length > 0 ? (
        <ul aria-label="Unusual orders, newest first" className="flex flex-col divide-y divide-border-subtle">
          {unusual.map((order) => (
            <li key={order.cof_id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
              <Link
                to="/sales/cofs/$cofId"
                params={{ cofId: String(order.cof_id) }}
                className="inline-flex min-h-11 items-center font-mono text-sm font-semibold text-primary-hover hover:underline md:min-h-0 md:text-xs"
              >
                {order.cof_number}
              </Link>
              <StatusBadge status={order.size} tone="warning" label={SIZE_LABEL[order.size]} />
              <span className="font-mono text-sm tabular-nums md:text-xs">{formatMoney(order.order_value)}</span>
              <span className="text-xs text-muted-foreground">{formatDate(order.ordered_at)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">No unusually large or small orders.</p>
      )}
    </div>
  );
}
