import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CircleCheck, CircleX, Eye } from "lucide-react";
import { AgingChip } from "@/components/AgingChip";
import { DataList, type DataListColumn } from "@/components/DataList";
import { DocumentChangeBoundary } from "@/components/DocumentChangeBoundary";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { StatusBadge } from "@/components/StatusBadge";
import { CancellationRequestDialog } from "@/components/sales/CancellationRequestDialog";
import { COF_PERMISSIONS, hasPermission } from "@/components/sales/cofRules";
import { useMeQuery } from "@/hooks/useAuth";
import {
  useCofsQuery,
  useConfirmCofCancellationMutation,
  useDeclineCofCancellationMutation,
} from "@/hooks/useClientOrderForms";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { daysSince, formatMoney } from "@/lib/format";
import { requireRole } from "@/lib/rbac";
import { toast } from "@/stores/toast.store";
import type { CancellationDecision, CofSummary } from "@/types/clientOrderForm";

const WAIT_WARN_DAYS = 1;
const WAIT_DANGER_DAYS = 2;

export const Route = createFileRoute("/_authenticated/sales/cancellations")({
  beforeLoad: requireRole("sales", "super_admin"),
  component: CancellationRequestsPage,
  errorComponent: RouteErrorFallback,
});

const COLUMNS: DataListColumn<CofSummary>[] = [
  {
    key: "cof_number",
    header: "COF #",
    mobile: "title",
    cell: (cof) => <span className="font-mono text-xs font-semibold text-primary-hover">{cof.cof_number}</span>,
  },
  { key: "client", header: "Client", mobile: "subtitle", cell: (cof) => <span className="font-medium">{cof.client?.name}</span> },
  { key: "status", header: "Order Status", mobile: "badge", cell: (cof) => <StatusBadge status={cof.order_status} /> },
  {
    key: "dr_number",
    header: "DR #",
    cell: (cof) => (cof.dr_number ? <span className="font-mono text-xs">{cof.dr_number}</span> : "—"),
  },
  { key: "total", header: "Total", align: "right", cell: (cof) => <span className="font-mono">{formatMoney(cof.total)}</span> },
  {
    key: "waiting",
    header: "Waiting",
    mobile: "meta",
    cell: (cof) => {
      const days = cof.cancellation_requested_at ? daysSince(cof.cancellation_requested_at) : 0;
      return days > 0 ? (
        <AgingChip days={days} warnAt={WAIT_WARN_DAYS} dangerAt={WAIT_DANGER_DAYS} />
      ) : (
        <span className="text-xs text-muted-foreground">Today</span>
      );
    },
  },
];

function CancellationRequestsPage() {
  const navigate = useNavigate();
  const user = useMeQuery().data;
  const isOnline = useOnlineStatus();
  const canDecide = hasPermission(user, COF_PERMISSIONS.confirmCancellation);
  const [page, setPage] = useState(1);
  const [deciding, setDeciding] = useState<{ cof: CofSummary; decision: CancellationDecision } | null>(null);
  const query = useCofsQuery({ cancellation_requested: 1, page });
  const openCof = (cof: CofSummary) => void navigate({ to: "/sales/cofs/$cofId", params: { cofId: String(cof.id) } });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Cancellation Requests"
        description="Clients asked to cancel these orders after they were forwarded. Confirm to cancel, or decline to keep the order."
      />

      <DataList
        label="Open cancellation requests"
        columns={COLUMNS}
        rows={query.data?.data}
        rowKey={(cof) => cof.id}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        isRefreshing={query.isFetching && query.isPlaceholderData}
        empty={{ title: "No open requests", description: "When a client asks to cancel a forwarded order, it waits here for you." }}
        onRowClick={openCof}
        rowActions={(cof) => [
          ...(canDecide
            ? [
                {
                  label: "Confirm Cancellation",
                  icon: CircleCheck,
                  destructive: true,
                  disabled: !isOnline,
                  onClick: () => setDeciding({ cof, decision: "confirm" as const }),
                },
                {
                  label: "Decline",
                  icon: CircleX,
                  disabled: !isOnline,
                  onClick: () => setDeciding({ cof, decision: "decline" as const }),
                },
              ]
            : []),
          { label: "View COF", icon: Eye, onClick: () => openCof(cof) },
        ]}
        footer={query.data && <Pagination meta={query.data.meta} onPageChange={setPage} />}
      />

      {deciding && (
        <DocumentChangeBoundary key={`${deciding.cof.id}-${deciding.decision}`} kind="order" id={deciding.cof.id} dialogOnly>
          <SettleCancellation
            cof={query.data?.data.find((cof) => cof.id === deciding.cof.id) ?? deciding.cof}
            decision={deciding.decision}
            onClose={() => setDeciding(null)}
          />
        </DocumentChangeBoundary>
      )}
    </div>
  );
}

function SettleCancellation({ cof, decision, onClose }: { cof: CofSummary; decision: CancellationDecision; onClose: () => void }) {
  const confirm = useConfirmCofCancellationMutation(cof.id);
  const decline = useDeclineCofCancellationMutation(cof.id);
  const mutation = decision === "confirm" ? confirm : decline;

  return (
    <CancellationRequestDialog
      decision={decision}
      cofNumber={cof.cof_number}
      picked={cof.order_status === "ready_for_delivery" ? true : null}
      isPending={mutation.isPending}
      error={mutation.error}
      onConfirm={() =>
        mutation.mutateAsync(undefined, {
          onSuccess: (updated) => {
            toast.info(decision === "confirm" ? `${updated.cof_number} cancelled.` : `${updated.cof_number} kept; the request was declined.`);
            onClose();
          },
        })
      }
      onClose={onClose}
    />
  );
}
