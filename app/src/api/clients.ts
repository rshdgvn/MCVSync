import { api } from "@/api/client";
import type { ClientInsights, ClientType, Zone } from "@/types/client";
import type { ClientProfile, CofSummary } from "@/types/clientOrderForm";
import type { Paginated } from "@/types/inventory";

export interface ListClientsParams {
  page?: number;
  per_page?: number;
  search?: string;
  zone_id?: number;
  client_type?: ClientType;
}

export interface CreateClientPayload {
  name: string;
  email: string;
  password: string;
  address: string;
  contact: string;
  zone_id: number;
  client_type: ClientType;
  branch_id: number | null;
}

const BASE_PATH = "/staff/clients";

export async function listClients(params: ListClientsParams = {}): Promise<Paginated<ClientProfile>> {
  const response = await api.get<Paginated<ClientProfile>>(BASE_PATH, { params });
  return response.data;
}

export async function getClient(id: number): Promise<ClientProfile> {
  const response = await api.get<ClientProfile>(`${BASE_PATH}/${id}`);
  return response.data;
}

export async function createClient(payload: CreateClientPayload): Promise<ClientProfile> {
  const response = await api.post<ClientProfile>(BASE_PATH, payload);
  return response.data;
}

export async function getClientInsights(id: number): Promise<ClientInsights> {
  const response = await api.get<ClientInsights>(`${BASE_PATH}/${id}/insights`);
  return response.data;
}

export async function listClientOrders(id: number, page: number): Promise<Paginated<CofSummary>> {
  const response = await api.get<Paginated<CofSummary>>(`${BASE_PATH}/${id}/orders`, { params: { page } });
  return response.data;
}

export async function listZones(): Promise<Zone[]> {
  const response = await api.get<Zone[]>("/staff/zones");
  return response.data;
}
