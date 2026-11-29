import type { QueryKey } from "@tanstack/react-query";
import { clientKeys } from "@/hooks/useClients";
import { cofKeys } from "@/hooks/useClientOrderForms";
import { cofFulfillmentKeys } from "@/hooks/useCofFulfillment";
import { discrepancyKeys } from "@/hooks/useDiscrepancies";
import { messageKeys } from "@/hooks/useIncomingMessages";
import { logisticsKeys } from "@/hooks/useLogistics";
import { paymentKeys } from "@/hooks/usePayments";
import { purchaseOrderKeys } from "@/hooks/usePurchaseOrders";
import { receivingKeys } from "@/hooks/useReceiving";
import { followUpKeys } from "@/hooks/useSalesFollowUps";
import { transferKeys } from "@/hooks/useTransfers";
import { queryClient } from "@/lib/queryClient";
import { createInvalidationBatch } from "@/lib/realtime/invalidationBatch";
import { useDocumentChangesStore } from "@/stores/documentChanges.store";
import type { CofStatus } from "@/types/clientOrderForm";
import type { DiscrepancyReferenceType } from "@/types/discrepancy";

export interface OrderEvent {
  cof_id: number;
  client_id: number;
  status: CofStatus;
}

export interface TransferEvent {
  transfer_id: number;
}

export interface PurchaseOrderEvent {
  purchase_order_id: number;
}

export interface PaymentEvent {
  payment_id: number;
  cof_id: number | null;
}

export interface DiscrepancyEvent {
  discrepancy_id: number;
  reference_type: DiscrepancyReferenceType;
  reference_id: number;
}

export function orderKeys(event: OrderEvent): QueryKey[] {
  return [
    cofKeys.detail(event.cof_id),
    cofKeys.lists(),
    cofKeys.followUps(),
    cofFulfillmentKeys.queues(),
    cofFulfillmentKeys.detail(event.cof_id),
    logisticsKeys.all,
    clientKeys.insights(event.client_id),
    clientKeys.ordersOf(event.client_id),
    ...(event.status === "pending_approval" ? [messageKeys.all] : []),
  ];
}

export function transferEventKeys(event: TransferEvent): QueryKey[] {
  return [transferKeys.detail(event.transfer_id), transferKeys.lists(), receivingKeys.session("transfer_request", event.transfer_id)];
}

export function purchaseOrderEventKeys(event: PurchaseOrderEvent): QueryKey[] {
  return [
    purchaseOrderKeys.detail(event.purchase_order_id),
    purchaseOrderKeys.lists(),
    receivingKeys.session("purchase_order", event.purchase_order_id),
  ];
}

export function paymentEventKeys(event: PaymentEvent): QueryKey[] {
  return [paymentKeys.all, ...(event.cof_id === null ? [] : [cofKeys.detail(event.cof_id)])];
}

export function discrepancyEventKeys(event: DiscrepancyEvent): QueryKey[] {
  const documentKeys =
    event.reference_type === "client_order_form"
      ? [cofKeys.detail(event.reference_id)]
      : [
          receivingKeys.session(event.reference_type, event.reference_id),
          event.reference_type === "purchase_order"
            ? purchaseOrderKeys.detail(event.reference_id)
            : transferKeys.detail(event.reference_id),
        ];
  return [discrepancyKeys.all, ...documentKeys];
}

export const DOCUMENT_QUERY_ROOTS: QueryKey[] = [
  cofKeys.all,
  logisticsKeys.all,
  transferKeys.all,
  purchaseOrderKeys.all,
  receivingKeys.all,
  paymentKeys.all,
  discrepancyKeys.all,
  messageKeys.all,
];

const invalidate = createInvalidationBatch(queryClient);

const { record } = useDocumentChangesStore.getState();

export function handleOrderChanged(event: OrderEvent): void {
  record("order", event.cof_id);
  invalidate(orderKeys(event));
}

export function handleTransferChanged(event: TransferEvent): void {
  record("transfer", event.transfer_id);
  invalidate(transferEventKeys(event));
}

export function handlePurchaseOrderChanged(event: PurchaseOrderEvent): void {
  record("purchase_order", event.purchase_order_id);
  invalidate(purchaseOrderEventKeys(event));
}

export function handlePaymentChanged(event: PaymentEvent): void {
  record("payment", event.payment_id);
  invalidate(paymentEventKeys(event));
}

export function handleDiscrepancyChanged(event: DiscrepancyEvent): void {
  record("discrepancy", event.discrepancy_id);
  invalidate(discrepancyEventKeys(event));
}

export function handleMessageLogged(): void {
  invalidate([messageKeys.all, followUpKeys.home()]);
}

export function refetchDocuments(): void {
  invalidate(DOCUMENT_QUERY_ROOTS);
}
