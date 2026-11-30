import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { isAxiosError } from "axios";
import { Ban, MessageSquareWarning, PackageCheck, Pencil } from "lucide-react";
import type { SimpleOrderAction } from "@/api/orders";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DetailCard, DetailField } from "@/components/DetailFields";
import { DetailHeader, type OverflowAction } from "@/components/DetailHeader";
import { DocumentChangeBoundary } from "@/components/DocumentChangeBoundary";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { StatusBadge } from "@/components/StatusBadge";
import { OrderActionDialog } from "@/components/orders/OrderActionDialog";
import { OrderBadges, PaymentBadge } from "@/components/orders/OrderBadges";
import { OrderLines } from "@/components/orders/OrderLines";
import { OrderTimeline } from "@/components/orders/OrderTimeline";
import { ReportIssueDialog } from "@/components/orders/ReportIssueDialog";
import { canCancel, canConfirmReceipt, canReportIssue, canRequestCancellation, canRevise, orderAmount } from "@/components/orders/orderRules";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useOrderQuery } from "@/hooks/useOrders";
import { getErrorMessage } from "@/lib/errors";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { useOrderDraftStore } from "@/stores/orderDraft.store";
import type { Order } from "@/types/order";

type OpenDialog = SimpleOrderAction | "report-issue" | "replace-draft";

const OFFLINE_REASON = "Reconnect to do this";

export const Route = createFileRoute("/_authenticated/orders/$orderId")({
  component: OrderDetailPage,
  errorComponent: RouteErrorFallback,
});

function OrderDetailPage() {
  const orderId = Number(Route.useParams().orderId);
  const query = useOrderQuery(orderId);

  if (query.isPending) {
    return <OrderDetailSkeleton />;
  }

  if (!query.data) {
    return (
      <div className="flex flex-col gap-4">
        <DetailHeader backTo="/orders" backLabel="Orders" title="Order" />
        <div className="border border-border bg-card">
          {isAxiosError(query.error) && query.error.response?.status === 404 ? (
            <EmptyState title="Order not found" description="This order doesn't exist or isn't on your account." />
          ) : (
            <ErrorState message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} />
          )}
        </div>
      </div>
    );
  }

  return (
    <DocumentChangeBoundary key={orderId} kind="order" id={orderId}>
      <OrderDetail order={query.data} />
    </DocumentChangeBoundary>
  );
}

function OrderDetail({ order }: { order: Order }) {
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const draftLines = useOrderDraftStore((state) => state.lines.size);
  const startRevision = useOrderDraftStore((state) => state.startRevision);
  const disabledReason = isOnline ? undefined : OFFLINE_REASON;

  function openRevision() {
    startRevision(order);
    void navigate({ to: "/orders/review" });
  }

  const overflowActions: OverflowAction[] = [
    ...(canCancel(order)
      ? [{ label: "Cancel Order", icon: Ban, destructive: true, disabledReason, onSelect: () => setDialog("cancel") }]
      : []),
    ...(canRequestCancellation(order)
      ? [{ label: "Request Cancellation", icon: Ban, destructive: true, disabledReason, onSelect: () => setDialog("request-cancellation") }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div>
        <DetailHeader
          backTo="/orders"
          backLabel="Orders"
          eyebrow="Order"
          title={<span className="font-mono">{order.order_number}</span>}
          meta={
            <>
              <OrderBadges order={order} />
              <PaymentBadge order={order} />
              <span>Ordered {formatDateTime(order.created_at)}</span>
            </>
          }
          overflowActions={overflowActions}
          primaryAction={
            canRevise(order) ? (
              <Button disabled={!isOnline} title={disabledReason} onClick={() => (draftLines > 0 ? setDialog("replace-draft") : openRevision())}>
                <Pencil />
                Revise Order
              </Button>
            ) : canConfirmReceipt(order) ? (
              <>
                {canReportIssue(order) && (
                  <Button variant="outline" disabled={!isOnline} title={disabledReason} onClick={() => setDialog("report-issue")}>
                    <MessageSquareWarning />
                    Report an Issue
                  </Button>
                )}
                <Button disabled={!isOnline} title={disabledReason} onClick={() => setDialog("confirm")}>
                  <PackageCheck />
                  Confirm Receipt
                </Button>
              </>
            ) : undefined
          }
        />
      </div>

      <OrderNotices order={order} />
      <OrderTimeline order={order} />

      <div className="grid gap-4 md:grid-cols-2">
        <DetailCard title="Delivery">
          {order.requested_delivery_date && (
            <DetailField label="Requested Delivery">{formatDate(order.requested_delivery_date)}</DetailField>
          )}
          <DetailField label="Expected Delivery">
            {order.forwarded_at ? order.request_delivery_date && formatDate(order.request_delivery_date) : "Confirmed once we approve your order"}
          </DetailField>
          {order.client_po_number && (
            <DetailField label="Your PO Number">
              <span className="font-mono break-all">{order.client_po_number}</span>
            </DetailField>
          )}
          {order.delivery_date && <DetailField label="Delivered On">{formatDate(order.delivery_date)}</DetailField>}
          {order.received_by && <DetailField label="Received By">{order.received_by}</DetailField>}
          {order.delivery_receipt_number && (
            <DetailField label="Delivery Receipt">
              <span className="font-mono">{order.delivery_receipt_number}</span>
            </DetailField>
          )}
          {order.notes && <DetailField label="Your Notes">{order.notes}</DetailField>}
        </DetailCard>

        <DetailCard title="Payment">
          {order.payment_status ? (
            <>
              <DetailField label="Status">
                <StatusBadge status={order.payment_status} />
              </DetailField>
              <DetailField label="Due Date">{order.payment_due_date && formatDate(order.payment_due_date)}</DetailField>
              <DetailField label="Amount">
                <span className="font-mono">{formatMoney(orderAmount(order))}</span>
              </DetailField>
            </>
          ) : (
            <DetailField label="Status">
              {order.order_status === "cancelled" ? "Nothing to pay" : "Payment starts once you confirm receipt"}
            </DetailField>
          )}
          <DetailField label="Terms">{order.terms}</DetailField>
        </DetailCard>
      </div>

      <OrderLines order={order} />

      {dialog === "report-issue" && <ReportIssueDialog order={order} onClose={() => setDialog(null)} />}
      {dialog === "replace-draft" && (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && setDialog(null)}
          title="Replace Your Draft?"
          description="You have an order you haven't placed yet. Revising this order discards it."
          confirmLabel="Discard and Revise"
          dismissLabel="Keep Draft"
          onConfirm={openRevision}
        />
      )}
      {dialog !== null && dialog !== "report-issue" && dialog !== "replace-draft" && (
        <OrderActionDialog order={order} action={dialog} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function OrderNotices({ order }: { order: Order }) {
  return (
    <>
      {order.order_status === "needs_revision" && (
        <Alert variant="warning">
          <AlertTitle>We need a change before approving this order</AlertTitle>
          <AlertDescription className="text-sm text-foreground">{order.revision_reason}</AlertDescription>
        </Alert>
      )}
      {order.cancellation_requested && (
        <Alert variant="warning">
          <AlertTitle>Cancellation requested</AlertTitle>
          <AlertDescription className="text-sm text-foreground">
            You asked to cancel this order. We'll update it once our team has decided.
          </AlertDescription>
        </Alert>
      )}
      {order.issue && (
        <Alert>
          <AlertTitle>Issue reported on {formatDate(order.issue.reported_at)}</AlertTitle>
          <AlertDescription className="text-sm text-foreground">{order.issue.description}</AlertDescription>
        </Alert>
      )}
    </>
  );
}

function OrderDetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-4">
      <Skeleton className="h-8 w-24" />
      <Skeleton className="h-12 w-48" />
      <Skeleton className="h-64 md:h-28" />
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
      <Skeleton className="h-48" />
    </div>
  );
}
