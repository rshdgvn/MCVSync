import { useState, type ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { Ban, CircleCheck, Phone } from "lucide-react";
import { AgingChip } from "@/components/AgingChip";
import { DataList, type DataListColumn } from "@/components/DataList";
import { DocumentChangeBoundary } from "@/components/DocumentChangeBoundary";
import { ConfirmDeliveryDialog } from "@/components/logistics/ConfirmDeliveryDialog";
import { CANCELLATION_BLOCK_REASON, CONFIRM_DELIVERY_PERMISSION, telephoneLink } from "@/components/logistics/deliveryRules";
import { hasPermission } from "@/components/sales/cofRules";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useMeQuery } from "@/hooks/useAuth";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { Paginated } from "@/types/inventory";
import type { ReadyOrder } from "@/types/logistics";

function CancellationWarning({ order }: { order: ReadyOrder }) {
  return (
    <Alert variant="destructive">
      <Ban />
      <AlertDescription>
        <span className="font-semibold">Don't deliver yet.</span> The client asked to cancel
        {order.cancellation_requested_at && ` on ${formatDateTime(order.cancellation_requested_at)}`}.
      </AlertDescription>
    </Alert>
  );
}

function ContactLink({ order }: { order: ReadyOrder }) {
  const href = telephoneLink(order.client_contact);

  if (!href) {
    return <span>{order.client_contact || "—"}</span>;
  }
  return (
    <a
      href={href}
      aria-label={`Call ${order.client_name} at ${order.client_contact}`}
      className="inline-flex min-h-11 items-center gap-1.5 font-medium whitespace-nowrap text-primary-hover hover:underline md:min-h-0"
    >
      <Phone className="size-4 shrink-0" />
      {order.client_contact}
    </a>
  );
}

const COLUMNS: DataListColumn<ReadyOrder>[] = [
  {
    key: "cof_number",
    header: "COF #",
    mobile: "title",
    cell: (order) => <span className="font-mono text-sm font-semibold whitespace-nowrap md:text-xs">{order.cof_number}</span>,
  },
  {
    key: "client",
    header: "Client",
    mobile: "subtitle",
    cell: (order) => (
      <span className="flex flex-col gap-1.5">
        <span className="font-medium text-foreground">{order.client_name}</span>
        {order.cancellation_requested && <CancellationWarning order={order} />}
      </span>
    ),
  },
  { key: "address", header: "Delivery Address", mobile: "subtitle", cell: (order) => order.delivery_address },
  { key: "contact", header: "Contact #", mobile: "subtitle", cell: (order) => <ContactLink order={order} /> },
  {
    key: "dr_number",
    header: "DR #",
    mobile: "meta",
    cell: (order) => (order.dr_number ? <span className="font-mono text-xs whitespace-nowrap">{order.dr_number}</span> : "—"),
  },
  {
    key: "total",
    header: "Order Total",
    align: "right",
    mobile: "meta",
    cell: (order) => <span className="font-mono">{formatMoney(order.order_total)}</span>,
  },
  {
    key: "days",
    header: "In Queue",
    mobile: "badge",
    cell: (order) =>
      order.days_in_queue === 0 ? (
        <span className="text-xs text-foreground-soft">Today</span>
      ) : (
        <AgingChip days={order.days_in_queue} warnAt={order.is_aging ? order.days_in_queue : Infinity} dangerAt={Infinity} />
      ),
  },
];

interface ReadyOrderListProps {
  query: UseQueryResult<Paginated<ReadyOrder>>;
  footer?: ReactNode;
}

export function ReadyOrderList({ query, footer }: ReadyOrderListProps) {
  const user = useMeQuery().data;
  const isOnline = useOnlineStatus();
  const [confirming, setConfirming] = useState<ReadyOrder | null>(null);
  const canConfirm = hasPermission(user, CONFIRM_DELIVERY_PERMISSION);

  return (
    <>
      <DataList
        label="Orders ready to deliver"
        columns={COLUMNS}
        rows={query.data?.data}
        rowKey={(order) => order.id}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        isRefreshing={query.isFetching && query.isPlaceholderData}
        empty={{ title: "Nothing to deliver", description: "Orders appear here once they are picked and released." }}
        primaryRowAction={
          canConfirm
            ? (order) => (
                <span className="inline-flex flex-col gap-1.5">
                  <Button
                    aria-label={`Confirm ${order.cof_number} delivered`}
                    disabled={!isOnline || order.cancellation_requested}
                    title={order.cancellation_requested ? CANCELLATION_BLOCK_REASON : isOnline ? undefined : "Reconnect to confirm a delivery"}
                    onClick={() => setConfirming(order)}
                  >
                    <CircleCheck />
                    Confirm Delivered
                  </Button>
                  {order.cancellation_requested && (
                    <span className="text-center text-xs whitespace-normal text-danger md:max-w-44">
                      {CANCELLATION_BLOCK_REASON}
                    </span>
                  )}
                </span>
              )
            : undefined
        }
        footer={footer}
      />

      {confirming && (
        <DocumentChangeBoundary key={confirming.id} kind="order" id={confirming.id} dialogOnly>
          <ConfirmDeliveryDialog
            order={query.data?.data.find((order) => order.id === confirming.id) ?? confirming}
            onClose={() => setConfirming(null)}
          />
        </DocumentChangeBoundary>
      )}
    </>
  );
}
