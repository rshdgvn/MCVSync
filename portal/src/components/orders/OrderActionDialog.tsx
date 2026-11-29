import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { SimpleOrderAction } from "@/api/orders";
import { orderAmount } from "@/components/orders/orderRules";
import { useOrderActionMutation } from "@/hooks/useOrders";
import { getErrorMessage } from "@/lib/errors";
import { formatMoney } from "@/lib/format";
import { toast } from "@/stores/toast.store";
import type { Order } from "@/types/order";

interface OrderActionDialogProps {
  order: Order;
  action: SimpleOrderAction;
  onClose: () => void;
}

interface ActionCopy {
  title: string;
  description: (order: Order) => string;
  confirmLabel: string;
  dismissLabel: string;
  destructive: boolean;
  success: string;
}

const COPY: Record<SimpleOrderAction, ActionCopy> = {
  confirm: {
    title: "Confirm Receipt",
    description: (order) =>
      `Confirm that you received ${order.order_number}. This completes the order and ${formatMoney(orderAmount(order))} becomes payable${order.terms ? ` (${order.terms})` : ""}. It can't be undone.`,
    confirmLabel: "Confirm Receipt",
    dismissLabel: "Not Yet",
    destructive: false,
    success: "Receipt confirmed. Thank you!",
  },
  cancel: {
    title: "Cancel Order",
    description: (order) => `Cancel ${order.order_number}? It hasn't been processed yet, so it is cancelled right away.`,
    confirmLabel: "Cancel Order",
    dismissLabel: "Keep Order",
    destructive: true,
    success: "Order cancelled.",
  },
  "request-cancellation": {
    title: "Request Cancellation",
    description: (order) =>
      `We're already preparing ${order.order_number}, so our team has to approve the cancellation. We'll update this order once it's decided.`,
    confirmLabel: "Request Cancellation",
    dismissLabel: "Keep Order",
    destructive: true,
    success: "Cancellation requested.",
  },
};

export function OrderActionDialog({ order, action, onClose }: OrderActionDialogProps) {
  const mutation = useOrderActionMutation(order.id);
  const copy = COPY[action];

  async function confirm() {
    await mutation.mutateAsync(action);
    toast.success(copy.success);
    onClose();
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => !next && onClose()}
      title={copy.title}
      description={copy.description(order)}
      confirmLabel={copy.confirmLabel}
      dismissLabel={copy.dismissLabel}
      destructive={copy.destructive}
      isPending={mutation.isPending}
      onConfirm={confirm}
      error={mutation.error ? getErrorMessage(mutation.error) : null}
    />
  );
}
