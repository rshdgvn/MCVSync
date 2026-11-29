import { StatusBadge } from "@/components/StatusBadge";
import { expiryDaysLabel } from "@/components/ExpiryChip";

const DANGER_DAYS = 7;

export function DaysLeftChip({ days }: { days: number }) {
  return <StatusBadge status="expiry" tone={days <= DANGER_DAYS ? "danger" : "warning"} label={expiryDaysLabel(days)} />;
}
