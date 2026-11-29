import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { isAxiosError } from "axios";
import { Plus, ShoppingCart } from "lucide-react";
import { DetailHeader } from "@/components/DetailHeader";
import { EmptyState } from "@/components/EmptyState";
import { FormError } from "@/components/FormError";
import { FormField, fieldA11yProps } from "@/components/FormField";
import { LoadingButton } from "@/components/LoadingButton";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { MicroLabel } from "@/components/MicroLabel";
import { DraftLineList } from "@/components/orders/DraftLineList";
import { OrderPlaced } from "@/components/orders/OrderPlaced";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useResubmitOrderMutation, useSubmitOrderMutation } from "@/hooks/useOrders";
import { getFieldErrors, getGeneralError, isNetworkError } from "@/lib/errors";
import { formatQuantity, toBusinessDate } from "@/lib/format";
import { useOrderDraftStore } from "@/stores/orderDraft.store";
import type { Item } from "@/types/inventory";
import type { Order } from "@/types/order";

const MAX_NOTES = 2000;
const MAX_PO_NUMBER = 100;
const CONFLICT = 409;

export const Route = createFileRoute("/_authenticated/orders/review")({
  component: ReviewOrderPage,
  errorComponent: RouteErrorFallback,
});

function ReviewOrderPage() {
  const [placed, setPlaced] = useState<{ order: Order; revised: boolean } | null>(null);
  const lineCount = useOrderDraftStore((state) => state.lines.size);
  const revising = useOrderDraftStore((state) => state.revising);

  if (placed) {
    return <OrderPlaced order={placed.order} revised={placed.revised} />;
  }

  if (lineCount === 0 && !revising) {
    return (
      <div className="border border-border bg-card">
        <EmptyState
          icon={ShoppingCart}
          title="No items added yet"
          description="Choose items from the catalog to build your order."
          action={<Button render={<Link to="/items" />}>Browse Items</Button>}
        />
      </div>
    );
  }

  return <ReviewOrder onPlaced={(order) => setPlaced({ order, revised: revising !== null })} />;
}

function ReviewOrder({ onPlaced }: { onPlaced: (order: Order) => void }) {
  const navigate = useNavigate();
  const isOnline = useOnlineStatus();
  const draftLines = useOrderDraftStore((state) => state.lines);
  const details = useOrderDraftStore((state) => state.details);
  const revising = useOrderDraftStore((state) => state.revising);
  const idempotencyKey = useOrderDraftStore((state) => state.idempotencyKey);
  const setQuantity = useOrderDraftStore((state) => state.setQuantity);
  const setDetails = useOrderDraftStore((state) => state.setDetails);
  const clear = useOrderDraftStore((state) => state.clear);
  const submitMutation = useSubmitOrderMutation();
  const resubmitMutation = useResubmitOrderMutation();
  const mutation = revising ? resubmitMutation : submitMutation;

  const lines = [...draftLines.values()];
  const totalQuantity = lines.reduce((sum, line) => sum + line.quantity, 0);
  const fieldErrors = getFieldErrors(mutation.error);
  const renderedFields = ["request_delivery_date", "client_po_number", "notes", ...lines.flatMap((_, index) => [`items.${index}.item_id`, `items.${index}.quantity`])];
  const alreadyPlaced = !revising && isAxiosError(mutation.error) && mutation.error.response?.status === CONFLICT;
  const unconfirmed = !revising && isNetworkError(mutation.error);

  function changeQuantity(item: Item, quantity: number) {
    mutation.reset();
    setQuantity(item, quantity);
  }

  async function submit() {
    const payload = {
      items: lines.map(({ item, quantity }) => ({ item_id: item.id, quantity })),
      request_delivery_date: details.deliveryDate || null,
      client_po_number: details.poNumber.trim() || null,
      notes: details.notes.trim() || null,
    };
    const order = revising
      ? await resubmitMutation.mutateAsync({ id: revising.id, payload })
      : await submitMutation.mutateAsync({ payload, idempotencyKey });
    onPlaced(order);
    clear();
  }

  function discard(to: "/items" | "/orders") {
    clear();
    void navigate({ to });
  }

  const submitButton = (
    <LoadingButton
      className="w-full md:w-auto"
      isPending={mutation.isPending}
      pendingText={revising ? "Resubmitting…" : "Placing Order…"}
      disabled={!isOnline || lines.length === 0 || alreadyPlaced}
      title={isOnline ? undefined : "Reconnect to place your order"}
      onClick={submit}
    >
      {revising ? "Resubmit Order" : "Place Order"}
    </LoadingButton>
  );

  return (
    <div className="flex flex-col gap-4">
      <div>
        <DetailHeader
          backTo={revising ? "/orders" : "/items"}
          backLabel={revising ? "Orders" : "Items"}
          eyebrow={revising ? "Revise Order" : "New Order"}
          title={revising ? <span className="font-mono">{revising.orderNumber}</span> : "Review Your Order"}
          overflowActions={[
            {
              label: revising ? "Discard Changes" : "Discard Order",
              destructive: true,
              onSelect: () => discard(revising ? "/orders" : "/items"),
            },
          ]}
          primaryAction={submitButton}
        />
      </div>

      {revising?.reason && (
        <Alert variant="warning">
          <AlertTitle>What we need you to change</AlertTitle>
          <AlertDescription className="text-sm text-foreground">{revising.reason}</AlertDescription>
        </Alert>
      )}

      {alreadyPlaced ? (
        <Alert variant="warning">
          <AlertTitle>An earlier attempt at this order already went through</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2 text-sm text-foreground">
            Check Orders before ordering again, so you don't order twice.
            <Button variant="outline" onClick={() => discard("/orders")}>
              Go to Orders
            </Button>
          </AlertDescription>
        </Alert>
      ) : unconfirmed ? (
        <FormError message="We couldn't confirm that your order arrived. Try again: it won't be placed twice." />
      ) : (
        <FormError message={getGeneralError(mutation.error, renderedFields)} />
      )}

      <section className="border border-border bg-card">
        <div className="flex items-center justify-between gap-2 border-b border-border-subtle px-4 py-3">
          <MicroLabel>Items</MicroLabel>
          <Button variant="outline" size="sm" render={<Link to="/items" />}>
            <Plus />
            Add Items
          </Button>
        </div>
        <div className="px-4">
          {lines.length === 0 ? (
            <EmptyState icon={ShoppingCart} title="No items left" description="Add at least one item to continue." />
          ) : (
            <DraftLineList lines={lines} onQuantityChange={changeQuantity} errors={fieldErrors} disabled={mutation.isPending} />
          )}
        </div>
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm md:text-ui">
          <span className="text-muted-foreground">
            {lines.length} {lines.length === 1 ? "item" : "items"}
          </span>
          <span className="font-mono font-semibold tabular-nums">Total quantity {formatQuantity(totalQuantity)}</span>
        </div>
      </section>

      <section className="flex flex-col gap-3 border border-border bg-card p-4">
        <div className="grid gap-3 md:grid-cols-2">
          <FormField
            label="Requested Delivery Date"
            htmlFor="order-delivery-date"
            layout="stacked"
            error={fieldErrors.request_delivery_date}
            hint="Optional. We confirm the date when we approve your order."
          >
            <Input
              {...fieldA11yProps("order-delivery-date", fieldErrors.request_delivery_date, true)}
              type="date"
              min={toBusinessDate(new Date())}
              value={details.deliveryDate}
              disabled={mutation.isPending}
              onChange={(event) => setDetails({ deliveryDate: event.target.value })}
            />
          </FormField>
          <FormField
            label="Your PO Number"
            htmlFor="order-po-number"
            layout="stacked"
            error={fieldErrors.client_po_number}
            hint="Optional. Your own reference for this order."
          >
            <Input
              {...fieldA11yProps("order-po-number", fieldErrors.client_po_number, true)}
              value={details.poNumber}
              maxLength={MAX_PO_NUMBER}
              autoComplete="off"
              disabled={mutation.isPending}
              onChange={(event) => setDetails({ poNumber: event.target.value })}
            />
          </FormField>
        </div>
        <FormField label="Notes" htmlFor="order-notes" layout="stacked" error={fieldErrors.notes} hint="Anything else we should know.">
          <Textarea
            {...fieldA11yProps("order-notes", fieldErrors.notes, true)}
            value={details.notes}
            maxLength={MAX_NOTES}
            disabled={mutation.isPending}
            onChange={(event) => setDetails({ notes: event.target.value })}
          />
        </FormField>
        <p className="text-sm text-muted-foreground md:text-xs">We confirm prices and terms when we approve your order.</p>
      </section>
    </div>
  );
}
