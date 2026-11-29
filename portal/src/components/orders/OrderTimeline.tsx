import { Check } from "lucide-react";
import { MicroLabel } from "@/components/MicroLabel";
import { timelineFor, type TimelineStep } from "@/components/orders/orderRules";
import { formatDate } from "@/lib/format";
import { statusInfo } from "@/lib/status";
import { cn } from "@/lib/utils";
import type { Order } from "@/types/order";

interface OrderTimelineProps {
  order: Order;
}

const STOPPED_STATUSES = new Set<TimelineStep["status"]>(["cancelled", "cancellation_requested"]);

function markerClass(step: TimelineStep): string {
  if (step.state === "done") {
    return "border-primary bg-primary text-primary-foreground";
  }
  if (step.state === "upcoming") {
    return "border-border bg-muted text-faint";
  }
  return STOPPED_STATUSES.has(step.status)
    ? "border-danger bg-danger-muted text-danger"
    : step.status === "needs_revision"
      ? "border-warning bg-warning-muted text-warning"
      : "border-primary bg-card text-primary";
}

export function OrderTimeline({ order }: OrderTimelineProps) {
  const steps = timelineFor(order);

  return (
    <section className="border border-border bg-card p-4">
      <MicroLabel className="mb-3">Status</MicroLabel>
      <ol aria-label="Order status timeline" className="flex flex-col md:flex-row">
        {steps.map((step, index) => (
          <li
            key={step.status}
            aria-current={step.state === "current" ? "step" : undefined}
            className="relative flex min-w-0 flex-1 gap-3 pb-4 last:pb-0 md:flex-col md:items-center md:gap-2 md:pb-0 md:text-center"
          >
            {index < steps.length - 1 && (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-7 bottom-0 left-[13px] w-0.5 md:top-[13px] md:right-auto md:bottom-auto md:left-[calc(50%+14px)] md:h-0.5 md:w-[calc(100%-28px)]",
                  step.state === "done" ? "bg-primary" : "bg-border",
                )}
              />
            )}
            <span
              aria-hidden="true"
              className={cn("flex size-7 shrink-0 items-center justify-center border font-mono text-xs font-bold", markerClass(step))}
            >
              {step.state === "done" ? <Check className="size-4" /> : index + 1}
            </span>
            <span className="flex min-w-0 flex-col pt-1 md:pt-0">
              <span
                className={cn(
                  "text-sm md:text-ui",
                  step.state === "current" ? "font-semibold text-foreground" : step.state === "done" ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {statusInfo(step.status).label}
              </span>
              {step.date && <span className="text-xs text-muted-foreground">{formatDate(step.date)}</span>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
