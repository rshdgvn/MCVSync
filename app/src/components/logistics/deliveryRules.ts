import { isAxiosError } from "axios";
import { toBusinessDate } from "@/lib/format";

export const CONFIRM_DELIVERY_PERMISSION = "logistics.confirm_delivery";

const CONFLICT = 409;
const HOURS_PER_DAY = 24;
const SHOW_DAYS_FROM_HOURS = 48;

export function isAlreadyDelivered(error: unknown): boolean {
  return isAxiosError(error) && error.response?.status === CONFLICT;
}

export function averageDeliveryLabel(hours: number | null): string {
  if (hours === null) {
    return "—";
  }
  return hours >= SHOW_DAYS_FROM_HOURS ? `${(hours / HOURS_PER_DAY).toFixed(1)} days` : `${hours.toFixed(1)} hrs`;
}

export function deliveryDateError(date: string, today: string, readyAt: string | null): string | null {
  if (!date) {
    return "Enter the delivery date.";
  }
  if (date > today) {
    return "The delivery date can't be in the future.";
  }
  if (readyAt && date < toBusinessDate(new Date(readyAt))) {
    return "The delivery date can't be before the order was ready for delivery.";
  }
  return null;
}

export function dateRangeError(from: string | undefined, to: string | undefined): string | null {
  return from && to && to < from ? "The end date can't be before the start date." : null;
}

export function telephoneLink(contact: string | null): string | null {
  const firstNumber = contact?.split(/[/,;]|\bor\b/i)[0] ?? "";
  const dialable = firstNumber.replace(/(?!^\+)[^\d]/g, "");
  return /\d{7,}/.test(dialable) ? `tel:${dialable}` : null;
}

export const CANCELLATION_BLOCK_REASON = "Can't be delivered until Sales or Purchasing settles the cancellation request.";
