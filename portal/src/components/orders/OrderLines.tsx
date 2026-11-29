import { DataList, type DataListColumn } from "@/components/DataList";
import { MicroLabel } from "@/components/MicroLabel";
import { hasPrices, orderAmount } from "@/components/orders/orderRules";
import { formatMoney, formatQuantity } from "@/lib/format";
import type { Order, OrderLine } from "@/types/order";

interface OrderLinesProps {
  order: Order;
}

const BASE_COLUMNS: DataListColumn<OrderLine>[] = [
  { key: "item", header: "Item", mobile: "title", cell: (line) => <span className="font-medium">{line.item.name}</span> },
  { key: "category", header: "Category", cell: (line) => line.item.category?.name ?? "—" },
  {
    key: "quantity",
    header: "Quantity",
    align: "right",
    cell: (line) => <span className="font-mono tabular-nums">{formatQuantity(line.quantity, line.item.unit?.name)}</span>,
  },
];

const PRICE_COLUMN: DataListColumn<OrderLine> = {
  key: "unit_cost",
  header: "Unit Price",
  align: "right",
  cell: (line) => <span className="font-mono tabular-nums">{formatMoney(line.unit_cost)}</span>,
};

const DISCOUNT_COLUMN: DataListColumn<OrderLine> = {
  key: "discount",
  header: "Discount",
  align: "right",
  cell: (line) => <span className="font-mono tabular-nums">{line.discount_percent > 0 ? `${line.discount_percent}%` : "—"}</span>,
};

const TOTAL_COLUMN: DataListColumn<OrderLine> = {
  key: "total",
  header: "Total",
  align: "right",
  cell: (line) => <span className="font-mono font-semibold tabular-nums">{formatMoney(line.total)}</span>,
};

function columnsFor(order: Order): DataListColumn<OrderLine>[] {
  const lines = order.items ?? [];
  return [
    ...BASE_COLUMNS,
    ...(hasPrices(order) ? [PRICE_COLUMN] : []),
    ...(hasPrices(order) && lines.some((line) => line.discount_percent > 0) ? [DISCOUNT_COLUMN] : []),
    ...(orderAmount(order) !== null ? [TOTAL_COLUMN] : []),
  ];
}

export function OrderLines({ order }: OrderLinesProps) {
  const amount = orderAmount(order);

  return (
    <section className="flex flex-col gap-2">
      <MicroLabel>Items</MicroLabel>
      <DataList
        label="Order items"
        columns={columnsFor(order)}
        rows={order.items}
        rowKey={(line) => line.item.id}
        isPending={false}
        onRetry={() => undefined}
        empty={{ title: "No items on this order" }}
        footer={
          amount !== null ? (
            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm md:px-3 md:text-ui">
              <span className="font-semibold text-foreground-soft">Order Total</span>
              <span className="font-mono text-base font-bold text-foreground tabular-nums">{formatMoney(amount)}</span>
            </div>
          ) : undefined
        }
      />
      {amount === null && order.order_status !== "cancelled" && (
        <p className="text-sm text-muted-foreground md:text-xs">Prices appear here once we approve your order.</p>
      )}
    </section>
  );
}
