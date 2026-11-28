import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { History, Percent, Plus } from "lucide-react";
import { DataList, type DataListColumn } from "@/components/DataList";
import { FilterBar } from "@/components/FilterBar";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { ClientCombobox } from "@/components/sales/ClientCombobox";
import { COF_PERMISSIONS, hasPermission } from "@/components/sales/cofRules";
import { DiscountHistoryDialog, SetDiscountDialog, toSalesItem } from "@/components/sales/DiscountDialogs";
import { Button } from "@/components/ui/button";
import { useMeQuery } from "@/hooks/useAuth";
import { useClientQuery, useDiscountsQuery } from "@/hooks/useClients";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { formatDate } from "@/lib/format";
import { requireRole } from "@/lib/rbac";
import type { StandingDiscount } from "@/types/client";
import type { ClientProfile, SalesItem } from "@/types/clientOrderForm";

interface DiscountSearch {
  client_id?: number;
}

type DiscountEditor = { client: ClientProfile | null; item: SalesItem | null; currentPercent: number | null };

export const Route = createFileRoute("/_authenticated/sales/discounts")({
  beforeLoad: requireRole("sales", "super_admin"),
  validateSearch: (search: Record<string, unknown>): DiscountSearch => {
    const clientId = Number(search.client_id);
    return { client_id: Number.isInteger(clientId) && clientId > 0 ? clientId : undefined };
  },
  component: DiscountsPage,
  errorComponent: RouteErrorFallback,
});

const COLUMNS: DataListColumn<StandingDiscount>[] = [
  {
    key: "client",
    header: "Client",
    mobile: "title",
    cell: (discount) => (
      <span className="flex flex-col">
        <span className="font-medium">{discount.client?.name}</span>
        <span className="text-xs text-muted-foreground">{discount.client?.zone?.name}</span>
      </span>
    ),
  },
  {
    key: "item",
    header: "Item",
    mobile: "subtitle",
    cell: (discount) => (
      <span className="flex flex-col">
        <span>{discount.item?.name}</span>
        <span className="font-mono text-xs text-muted-foreground">{discount.item?.sku}</span>
      </span>
    ),
  },
  {
    key: "percent",
    header: "Discount %",
    align: "right",
    mobile: "badge",
    cell: (discount) => <span className="font-mono font-semibold">{discount.discount_percent}%</span>,
  },
  {
    key: "updated",
    header: "Last Updated",
    mobile: "meta",
    cell: (discount) => (
      <span className="flex flex-col">
        <span>{formatDate(discount.created_at)}</span>
        {discount.set_by && <span className="text-xs text-muted-foreground">by {discount.set_by}</span>}
      </span>
    ),
  },
];

function DiscountsPage() {
  const navigate = useNavigate();
  const user = useMeQuery().data;
  const isOnline = useOnlineStatus();
  const clientId = Route.useSearch().client_id;
  const clientFilter = useClientQuery(clientId ?? 0, clientId !== undefined);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<DiscountEditor | null>(null);
  const [historyOf, setHistoryOf] = useState<StandingDiscount | null>(null);
  const query = useDiscountsQuery({ page, search: search || undefined, client_id: clientId });
  const canSet = hasPermission(user, COF_PERMISSIONS.setDiscount);
  const offlineReason = isOnline ? undefined : "Reconnect to change discounts";

  function filterByClient(client: ClientProfile | null) {
    setPage(1);
    void navigate({ to: "/sales/discounts", search: { client_id: client?.id } });
  }

  const setButton = canSet && (
    <Button
      disabled={offlineReason !== undefined}
      title={offlineReason}
      onClick={() => setEditing({ client: clientFilter.data ?? null, item: null, currentPercent: null })}
    >
      <Plus />
      Set Discount
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Discounts"
        description="Standing discounts per client and item. They prefill on every COF and can still be changed per order."
        primaryAction={setButton}
      />

      <FilterBar
        search={search}
        onSearchChange={(next) => {
          setSearch(next);
          setPage(1);
        }}
        searchPlaceholder="Search by client, item or SKU…"
        activeFilterCount={clientId === undefined ? 0 : 1}
        onClearFilters={() => filterByClient(null)}
      >
        <div className="w-full md:w-64">
          <ClientCombobox id="discount-filter-client" value={clientFilter.data ?? null} onChange={filterByClient} />
        </div>
      </FilterBar>

      <DataList
        label="Standing discounts"
        columns={COLUMNS}
        rows={query.data?.data}
        rowKey={(discount) => discount.id}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        isRefreshing={query.isFetching && query.isPlaceholderData}
        empty={
          search || clientId
            ? { title: "No discounts found", description: "Try a different client, item or SKU." }
            : { title: "No standing discounts yet", description: "Set one to prefill it on every COF for that client.", action: setButton || undefined }
        }
        rowActions={(discount) => [
          ...(canSet
            ? [
                {
                  label: "Set Discount",
                  icon: Percent,
                  disabled: !isOnline,
                  onClick: () =>
                    setEditing({
                      client: discount.client ?? null,
                      item: discount.item ? toSalesItem(discount.item) : null,
                      currentPercent: discount.discount_percent,
                    }),
                },
              ]
            : []),
          { label: "History", icon: History, onClick: () => setHistoryOf(discount) },
        ]}
        footer={query.data && <Pagination meta={query.data.meta} onPageChange={setPage} />}
      />

      {editing && <SetDiscountDialog {...editing} onClose={() => setEditing(null)} />}
      {historyOf && <DiscountHistoryDialog discount={historyOf} onClose={() => setHistoryOf(null)} />}
    </div>
  );
}
