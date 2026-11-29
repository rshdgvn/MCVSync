import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ClipboardCheck, Eye } from "lucide-react";
import { AgingChip } from "@/components/AgingChip";
import { DataList, type DataListColumn } from "@/components/DataList";
import { DocumentChangeBoundary } from "@/components/DocumentChangeBoundary";
import { FilterTabs, type FilterTab } from "@/components/FilterTabs";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { StatusBadge } from "@/components/StatusBadge";
import { COF_PERMISSIONS, hasPermission, shortCofLines } from "@/components/sales/cofRules";
import { DispatchReviewDialog } from "@/components/sales/DispatchReviewDialog";
import { useMeQuery } from "@/hooks/useAuth";
import { useDispatchLogQuery, useDispatchQueueQuery } from "@/hooks/useSalesFollowUps";
import { daysSince, formatDateTime } from "@/lib/format";
import { requireRole } from "@/lib/rbac";
import type { CofSummary } from "@/types/clientOrderForm";

type DispatchTab = "waiting" | "log";

const WAIT_WARN_DAYS = 1;
const WAIT_DANGER_DAYS = 2;

export const Route = createFileRoute("/_authenticated/sales/dispatch")({
  beforeLoad: requireRole("sales", "super_admin"),
  validateSearch: (search: Record<string, unknown>): { tab?: DispatchTab } => ({
    tab: search.tab === "log" ? "log" : undefined,
  }),
  component: DispatchPage,
  errorComponent: RouteErrorFallback,
});

function shortSummary(cof: CofSummary): string {
  const short = shortCofLines(cof.items ?? []);
  const names = short.map((line) => `${line.item.name} ${line.quantity_picked}/${line.quantity}`).join(", ");
  const total = cof.items?.length ?? 0;
  return `${short.length} of ${total} ${total === 1 ? "line" : "lines"} short · ${names}`;
}

const WAITING_COLUMNS: DataListColumn<CofSummary>[] = [
  {
    key: "cof_number",
    header: "COF #",
    mobile: "title",
    cell: (cof) => <span className="font-mono text-xs font-semibold text-primary-hover">{cof.cof_number}</span>,
  },
  { key: "client", header: "Client", mobile: "subtitle", cell: (cof) => <span className="font-medium">{cof.client?.name}</span> },
  {
    key: "short",
    header: "What's Short",
    className: "max-w-80",
    cell: (cof) => <span className="line-clamp-2 text-sm text-foreground-soft">{shortSummary(cof)}</span>,
  },
  {
    key: "state",
    header: "Status",
    mobile: "badge",
    cell: (cof) =>
      cof.dispatch_hold ? (
        <StatusBadge status="on_hold" label={cof.dispatch_hold.held_by ? `On hold · ${cof.dispatch_hold.held_by}` : undefined} />
      ) : (
        <StatusBadge status="pending" label="Waiting for Decision" />
      ),
  },
  {
    key: "waiting",
    header: "Waiting",
    mobile: "meta",
    cell: (cof) => {
      const days = cof.picking_completed_at ? daysSince(cof.picking_completed_at) : 0;
      return days > 0 ? (
        <AgingChip days={days} warnAt={WAIT_WARN_DAYS} dangerAt={WAIT_DANGER_DAYS} />
      ) : (
        <span className="text-xs text-muted-foreground">Today</span>
      );
    },
  },
];

const LOG_COLUMNS: DataListColumn<CofSummary>[] = [
  {
    key: "cof_number",
    header: "COF #",
    mobile: "title",
    cell: (cof) => <span className="font-mono text-xs font-semibold text-primary-hover">{cof.cof_number}</span>,
  },
  { key: "client", header: "Client", mobile: "subtitle", cell: (cof) => <span className="font-medium">{cof.client?.name}</span> },
  {
    key: "result",
    header: "Result",
    mobile: "badge",
    cell: (cof) =>
      cof.checked_by ? (
        <span className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status="approved" label={`Approved by ${cof.checked_by}`} />
          {(cof.accepted_shortfalls_count ?? 0) > 0 && (
            <span className="text-xs text-muted-foreground">
              {cof.accepted_shortfalls_count} {cof.accepted_shortfalls_count === 1 ? "shortfall" : "shortfalls"} accepted
            </span>
          )}
        </span>
      ) : (
        <StatusBadge status="cleared" label="Cleared automatically" />
      ),
  },
  { key: "status", header: "Order Status", cell: (cof) => <StatusBadge status={cof.order_status} /> },
  {
    key: "ready",
    header: "Released",
    mobile: "meta",
    cell: (cof) => <span className="font-mono text-xs">{formatDateTime(cof.ready_for_delivery_at)}</span>,
  },
];

function DispatchPage() {
  const navigate = useNavigate();
  const user = useMeQuery().data;
  const canDecide = hasPermission(user, COF_PERMISSIONS.approveDispatch);
  const [tab, setTab] = useState<DispatchTab>(Route.useSearch().tab ?? "waiting");
  const [waitingPage, setWaitingPage] = useState(1);
  const [logPage, setLogPage] = useState(1);
  const [reviewing, setReviewing] = useState<CofSummary | null>(null);
  const queue = useDispatchQueueQuery(waitingPage);
  const log = useDispatchLogQuery(logPage, tab === "log");
  const openCof = (cof: CofSummary) => void navigate({ to: "/sales/cofs/$cofId", params: { cofId: String(cof.id) } });

  const tabs: FilterTab<DispatchTab>[] = [
    { value: "waiting", label: "Waiting for Decision", count: queue.data?.meta.total },
    { value: "log", label: "Approved / Cleared" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Dispatch Queue"
        description="Orders Purchasing couldn't fully pick wait here for your decision. Clean picks clear on their own."
      />

      <FilterTabs ariaLabel="Dispatch views" value={tab} onChange={setTab} tabs={tabs} />

      {tab === "waiting" ? (
        <DataList
          label="Orders waiting for a dispatch decision"
          columns={WAITING_COLUMNS}
          rows={queue.data?.data}
          rowKey={(cof) => cof.id}
          isPending={queue.isPending}
          error={queue.error}
          onRetry={() => void queue.refetch()}
          isRefreshing={queue.isFetching && queue.isPlaceholderData}
          empty={{ title: "Nothing waiting", description: "Short picks from Purchasing appear here for your decision." }}
          onRowClick={setReviewing}
          rowActions={(cof) => [
            { label: "Review", icon: ClipboardCheck, onClick: () => setReviewing(cof) },
            { label: "View COF", icon: Eye, onClick: () => openCof(cof) },
          ]}
          footer={queue.data && <Pagination meta={queue.data.meta} onPageChange={setWaitingPage} />}
        />
      ) : (
        <DataList
          label="Approved and cleared orders"
          columns={LOG_COLUMNS}
          rows={log.data?.data}
          rowKey={(cof) => cof.id}
          isPending={log.isPending}
          error={log.error}
          onRetry={() => void log.refetch()}
          isRefreshing={log.isFetching && log.isPlaceholderData}
          empty={{ title: "Nothing released yet", description: "Orders released to Logistics appear here for reference." }}
          onRowClick={openCof}
          rowActions={(cof) => [{ label: "View COF", icon: Eye, onClick: () => openCof(cof) }]}
          footer={log.data && <Pagination meta={log.data.meta} onPageChange={setLogPage} />}
        />
      )}

      {reviewing && (
        <DocumentChangeBoundary key={reviewing.id} kind="order" id={reviewing.id} dialogOnly>
          <DispatchReviewDialog
            cof={queue.data?.data.find((cof) => cof.id === reviewing.id) ?? reviewing}
            canDecide={canDecide}
            onClose={() => setReviewing(null)}
          />
        </DocumentChangeBoundary>
      )}
    </div>
  );
}
