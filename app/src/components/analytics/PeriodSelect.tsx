import { SelectField } from "@/components/SelectField";
import type { AnalyticsPeriod } from "@/types/salesAnalytics";

export const ANALYTICS_PERIODS: readonly { value: AnalyticsPeriod; label: string }[] = [
  { value: "this_month", label: "This Month" },
  { value: "last_30", label: "Last 30 Days" },
  { value: "last_90", label: "Last 90 Days" },
];

interface PeriodSelectProps {
  value: AnalyticsPeriod;
  onChange: (period: AnalyticsPeriod) => void;
}

export function PeriodSelect({ value, onChange }: PeriodSelectProps) {
  return (
    <SelectField
      value={value}
      onChange={(next) => onChange(ANALYTICS_PERIODS.find((period) => period.value === next)?.value ?? "this_month")}
      placeholder="Period"
      triggerProps={{ className: "w-full md:w-44", "aria-label": "Period" }}
      options={[...ANALYTICS_PERIODS]}
    />
  );
}
