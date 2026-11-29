import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import type { Trend } from "@/components/analytics/analyticsRules";
import { cn } from "@/lib/utils";

interface StatTrendProps {
  trend: Trend | null;
  comparedTo: string;
}

const ICONS = { up: ArrowUp, down: ArrowDown, flat: Minus };
const WORDS = { up: "Up", down: "Down", flat: "No change," };

export function StatTrend({ trend, comparedTo }: StatTrendProps) {
  if (!trend) {
    return <span>Nothing to compare in {comparedTo}</span>;
  }
  const Icon = ICONS[trend.direction];

  return (
    <span className="inline-flex flex-wrap items-center gap-x-1">
      <span
        className={cn(
          "inline-flex items-center gap-0.5 font-semibold",
          trend.good === null ? "text-muted-foreground" : trend.good ? "text-success" : "text-danger",
        )}
      >
        <Icon aria-hidden="true" className="size-3" />
        <span className="sr-only">{WORDS[trend.direction]} </span>
        {trend.text}
      </span>
      vs {comparedTo}
    </span>
  );
}
