import { api } from "@/api/client";
import type { Paginated } from "@/types/inventory";
import type { SalesItem } from "@/types/clientOrderForm";

export interface CatalogSearchParams {
  page?: number;
  search?: string;
  per_page?: number;
}

export async function searchSalesItems(params: CatalogSearchParams): Promise<Paginated<SalesItem>> {
  const response = await api.get<Paginated<SalesItem>>("/staff/sales/items", { params });
  return response.data;
}
