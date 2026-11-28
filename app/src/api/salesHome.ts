import { api } from "@/api/client";
import type { SalesHomeSummary } from "@/types/client";

export async function getSalesHome(): Promise<SalesHomeSummary> {
  const response = await api.get<SalesHomeSummary>("/staff/sales/home");
  return response.data;
}
