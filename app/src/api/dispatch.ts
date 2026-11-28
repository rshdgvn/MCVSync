import { api } from "@/api/client";
import type { CofSummary } from "@/types/clientOrderForm";
import type { Paginated } from "@/types/inventory";

const BASE_PATH = "/staff/client-order-forms";

export async function listDispatchQueue(page: number): Promise<Paginated<CofSummary>> {
  const response = await api.get<Paginated<CofSummary>>(`${BASE_PATH}/dispatch-queue`, { params: { page } });
  return response.data;
}

export async function listDispatchLog(page: number): Promise<Paginated<CofSummary>> {
  const response = await api.get<Paginated<CofSummary>>(`${BASE_PATH}/dispatch-log`, { params: { page } });
  return response.data;
}

export async function approveDispatch(id: number, note: string | null): Promise<CofSummary> {
  const response = await api.post<CofSummary>(`${BASE_PATH}/${id}/dispatch/approve`, { note });
  return response.data;
}

export async function holdDispatch(id: number, note: string): Promise<CofSummary> {
  const response = await api.post<CofSummary>(`${BASE_PATH}/${id}/dispatch/hold`, { note });
  return response.data;
}
