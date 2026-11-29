import type { Compared } from "@/types/salesAnalytics";

export type Direction = "up" | "down" | "flat";

export interface Trend {
  direction: Direction;
  text: string;
  good: boolean | null;
}

export function percentTrend({ current, previous }: Compared<number>): Trend | null {
  if (previous === 0) {
    return null;
  }
  const change = Math.round(((current - previous) / previous) * 100);
  return { direction: directionOf(change), text: `${Math.abs(change)}%`, good: change === 0 ? null : change > 0 };
}

export function pointTrend({ current, previous }: Compared<number | null>, unit: string): Trend | null {
  if (current === null || previous === null) {
    return null;
  }
  const change = Math.round((current - previous) * 10) / 10;
  return { direction: directionOf(change), text: `${Math.abs(change)} ${unit}`, good: change === 0 ? null : change < 0 };
}

function directionOf(change: number): Direction {
  return change > 0 ? "up" : change < 0 ? "down" : "flat";
}

const HOURS_PER_DAY = 24;
const SHOW_DAYS_FROM_HOURS = 48;

export function durationLabel(hours: number | null): string {
  if (hours === null) {
    return "—";
  }
  return hours < SHOW_DAYS_FROM_HOURS ? `${hours} hrs` : `${Math.round((hours / HOURS_PER_DAY) * 10) / 10} days`;
}

export function sharePercent(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100);
}

export function barHeights(values: number[]): number[] {
  const highest = Math.max(0, ...values);
  return values.map((value) => (highest === 0 ? 0 : Math.round((value / highest) * 1000) / 10));
}
