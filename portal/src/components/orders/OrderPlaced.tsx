import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Order } from "@/types/order";

interface OrderPlacedProps {
  order: Order;
  revised: boolean;
}

export function OrderPlaced({ order, revised }: OrderPlacedProps) {
  return (
    <section role="status" className="mx-auto flex w-full max-w-md flex-col items-center gap-3 border border-border bg-card px-6 py-10 text-center">
      <span className="flex size-12 items-center justify-center bg-success-muted text-success">
        <Check className="size-6" />
      </span>
      <h1 className="text-lg font-bold tracking-tight text-foreground">{revised ? "Order Resubmitted" : "Order Placed"}</h1>
      <p className="font-mono text-sm font-semibold text-primary-hover">{order.order_number}</p>
      <p className="text-sm text-muted-foreground md:text-ui">
        Thank you. Your order is pending approval. You can follow its status, prices and delivery from Orders.
      </p>
      <div className="mt-2 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
        <Button render={<Link to="/orders/$orderId" params={{ orderId: String(order.id) }} />}>View Order</Button>
        <Button variant="outline" render={<Link to="/items" />}>
          Back to Items
        </Button>
      </div>
    </section>
  );
}
