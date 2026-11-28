import { api } from "@/api/client";
import type { StandingDiscount } from "@/types/client";
import type { Paginated } from "@/types/inventory";

export interface ListDiscountsParams {
  page?: number;
  per_page?: number;
  search?: string;
  client_id?: number;
  item_id?: number;
}

export interface SetDiscountPayload {
  client_id: number;
  item_id: number;
  discount_percent: number;
}

const BASE_PATH = "/staff/client-discounts";
const STANDING_DISCOUNT_PAGE_SIZE = 100;

export async function listDiscounts(params: ListDiscountsParams = {}): Promise<Paginated<StandingDiscount>> {
  const response = await api.get<Paginated<StandingDiscount>>(BASE_PATH, { params });
  return response.data;
}

export async function standingDiscounts(clientId: number): Promise<Map<number, number>> {
  const page = await listDiscounts({ client_id: clientId, per_page: STANDING_DISCOUNT_PAGE_SIZE });
  return new Map(page.data.flatMap((discount) => (discount.item ? [[discount.item.id, discount.discount_percent] as const] : [])));
}

export async function discountHistory(clientId: number, itemId: number): Promise<StandingDiscount[]> {
  const response = await api.get<StandingDiscount[]>(`${BASE_PATH}/${clientId}/${itemId}/history`);
  return response.data;
}

export async function setDiscount(payload: SetDiscountPayload): Promise<StandingDiscount> {
  const response = await api.post<StandingDiscount>(BASE_PATH, payload);
  return response.data;
}
