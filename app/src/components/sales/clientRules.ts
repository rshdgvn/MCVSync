import type { ClientInsights } from "@/types/client";

export const CLIENT_QUIET_DAYS = 30;
export const CLIENT_QUIET_DANGER_DAYS = 60;
const OVERDUE_RATIO = 1.5;

export const CLIENT_TYPES = [
  { value: "direct", label: "Direct" },
  { value: "reseller", label: "Reseller" },
] as const;

export function orderFrequencyLabel(averageDays: number | null): string {
  if (averageDays === null) {
    return "Not enough orders yet";
  }
  const days = Math.max(1, Math.round(averageDays));
  return `Every ${days} ${days === 1 ? "day" : "days"}`;
}

export function isOrderOverdue(insights: Pick<ClientInsights, "overdue_ratio">): boolean {
  return insights.overdue_ratio !== null && insights.overdue_ratio >= OVERDUE_RATIO;
}
