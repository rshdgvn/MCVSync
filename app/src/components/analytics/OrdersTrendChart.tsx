import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { MicroLabel } from "@/components/MicroLabel";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import type { WeeklyVolume } from "@/types/salesAnalytics";

interface OrdersTrendChartProps {
  weeks: WeeklyVolume[];
}

const CHART_HEIGHT = 140;
const SYNC_ID = "weekly-volume";
const Y_AXIS_WIDTH = 44;
const MARGIN = { top: 8, right: 12, bottom: 0, left: 0 };
const TICK = { fontSize: 11, fill: "var(--muted-foreground)" };

const compactNumber = new Intl.NumberFormat("en-PH", { notation: "compact", maximumFractionDigits: 1 });

function weekLabel(weekStart: string): string {
  return formatDate(weekStart).replace(/, \d{4}$/, "");
}

function WeekTooltip({ active, payload }: TooltipContentProps) {
  const week = payload?.[0]?.payload as WeeklyVolume | undefined;
  if (!active || !week) {
    return null;
  }
  return (
    <div className="border border-border bg-card px-3 py-2 text-xs text-foreground shadow-sm">
      <p className="text-muted-foreground">Week of {formatDate(week.week_start)}</p>
      <p className="font-semibold">
        {formatNumber(week.order_count)} {week.order_count === 1 ? "order" : "orders"}
      </p>
      <p className="font-semibold">{formatMoney(week.order_value)}</p>
    </div>
  );
}

export default function OrdersTrendChart({ weeks }: OrdersTrendChartProps) {
  return (
    <div className="flex flex-col gap-4">
      <figure aria-label="Orders per week">
        <MicroLabel className="mb-1">Orders</MicroLabel>
        <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
          <BarChart data={weeks} syncId={SYNC_ID} margin={MARGIN} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
            <XAxis dataKey="week_start" tickFormatter={weekLabel} tick={TICK} tickLine={false} axisLine={false} minTickGap={16} />
            <YAxis allowDecimals={false} tick={TICK} tickLine={false} axisLine={false} width={Y_AXIS_WIDTH} />
            <Tooltip content={WeekTooltip} cursor={{ fill: "var(--subtle)" }} />
            <Bar dataKey="order_count" name="Orders" fill="var(--primary)" maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </figure>
      <figure aria-label="Order value per week">
        <MicroLabel className="mb-1">Order Value (₱)</MicroLabel>
        <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
          <LineChart data={weeks} syncId={SYNC_ID} margin={MARGIN} accessibilityLayer>
            <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
            <XAxis dataKey="week_start" tickFormatter={weekLabel} tick={TICK} tickLine={false} axisLine={false} minTickGap={16} padding={{ left: 12, right: 12 }} />
            <YAxis tickFormatter={(value: number) => compactNumber.format(value)} tick={TICK} tickLine={false} axisLine={false} width={Y_AXIS_WIDTH} />
            <Tooltip content={WeekTooltip} cursor={{ stroke: "var(--border)" }} />
            <Line
              type="linear"
              dataKey="order_value"
              name="Order value"
              stroke="var(--primary)"
              strokeWidth={2}
              dot={{ r: 4, fill: "var(--primary)", stroke: "var(--card)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </figure>
    </div>
  );
}
