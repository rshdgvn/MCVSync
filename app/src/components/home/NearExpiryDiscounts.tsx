import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { SectionTitle } from "@/components/SectionTitle";
import { DaysLeftChip } from "@/components/sales/DaysLeftChip";
import { SuggestedDiscountButton } from "@/components/sales/SuggestedDiscountButton";
import { useExpiryAlertsQuery } from "@/hooks/useSalesAnalytics";
import { formatNumber } from "@/lib/format";

const PREVIEW_SIZE = 5;

interface NearExpiryDiscountsProps {
  showBranch: boolean;
}

export function NearExpiryDiscounts({ showBranch }: NearExpiryDiscountsProps) {
  const query = useExpiryAlertsQuery({ suggested: 1, per_page: PREVIEW_SIZE });
  const alerts = query.data?.data ?? [];

  if (alerts.length === 0) {
    return null;
  }

  return (
    <section aria-label="Near-expiry discounts">
      <SectionTitle
        actions={
          <Link to="/sales/items-expiry" className="inline-flex items-center gap-1 text-xs font-medium text-primary-hover hover:underline">
            View all ({formatNumber(query.data?.meta.total)})
            <ChevronRight className="size-3" />
          </Link>
        }
      >
        Near-Expiry Discounts
      </SectionTitle>
      <ul className="divide-y divide-border-subtle border border-l-4 border-border border-l-info bg-card">
        {alerts.map((alert) => (
          <li key={`${alert.item.id}-${alert.branch.id}`} className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-semibold text-foreground md:text-ui">{alert.item.name}</span>
              <span className="text-xs text-muted-foreground">
                <span className="font-mono">{alert.item.sku}</span>
                {showBranch && ` · ${alert.branch.name}`} · suggested discount{" "}
                <span className="font-semibold text-foreground">{alert.suggested_discount_percent}%</span>
              </span>
            </span>
            <span className="flex items-center justify-between gap-3 md:justify-end">
              <DaysLeftChip days={alert.days_remaining} />
              <SuggestedDiscountButton alert={alert} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
