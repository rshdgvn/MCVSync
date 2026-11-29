import { StatusBadge } from "@/components/StatusBadge";
import type { Order } from "@/types/order";

interface OrderBadgesProps {
  order: Order;
}

export function OrderBadges({ order }: OrderBadgesProps) {
  return (
    <span className="flex flex-wrap gap-1">
      <StatusBadge status={order.order_status} />
      {order.cancellation_requested && <StatusBadge status="cancellation_requested" />}
    </span>
  );
}

export function PaymentBadge({ order }: OrderBadgesProps) {
  return order.payment_status ? <StatusBadge status={order.payment_status} /> : null;
}
