import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Eye, Plus } from "lucide-react";
import { AgingChip } from "@/components/AgingChip";
import { DataList, type DataListColumn } from "@/components/DataList";
import { FilterBar } from "@/components/FilterBar";
import { FilterTabs, type FilterTab } from "@/components/FilterTabs";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { SelectField } from "@/components/SelectField";
import { StatusBadge } from "@/components/StatusBadge";
import { CLIENT_QUIET_DANGER_DAYS, CLIENT_QUIET_DAYS } from "@/components/sales/clientRules";
import { COF_PERMISSIONS, hasPermission } from "@/components/sales/cofRules";
import { NewClientDialog } from "@/components/sales/NewClientDialog";
import { Button } from "@/components/ui/button";
import { useMeQuery } from "@/hooks/useAuth";
import { useClientsQuery, useZonesQuery } from "@/hooks/useClients";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { daysSince, formatDate, formatNumber } from "@/lib/format";
import { requireRole, seesAllBranches } from "@/lib/rbac";
import type { ClientType } from "@/types/client";
import type { ClientProfile } from "@/types/clientOrderForm";

type TypeTab = ClientType | "all";

const ALL_ZONES = "all";

export const Route = createFileRoute("/_authenticated/sales/clients/")({
  beforeLoad: requireRole("sales", "super_admin"),
  component: ClientsPage,
  errorComponent: RouteErrorFallback,
});

const COLUMNS: DataListColumn<ClientProfile>[] = [
  {
    key: "name",
    header: "Client",
    mobile: "title",
    cell: (client) => (
      <span className="flex flex-col">
        <span className="font-medium">{client.name}</span>
        <span className="text-xs text-muted-foreground">{client.email}</span>
      </span>
    ),
  },
  { key: "zone", header: "Zone", mobile: "subtitle", cell: (client) => client.zone?.name ?? "—" },
  { key: "type", header: "Type", mobile: "badge", cell: (client) => <StatusBadge status={client.client_type} /> },
  {
    key: "last_order",
    header: "Last Order",
    mobile: "meta",
    cell: (client) => {
      if (!client.last_order_at) {
        return <span className="text-xs text-muted-foreground">No orders yet</span>;
      }
      const quietDays = daysSince(client.last_order_at);
      return (
        <span className="flex flex-wrap items-center gap-1.5">
          <span>{formatDate(client.last_order_at)}</span>
          {quietDays >= CLIENT_QUIET_DAYS && <AgingChip days={quietDays} warnAt={CLIENT_QUIET_DAYS} dangerAt={CLIENT_QUIET_DANGER_DAYS} />}
        </span>
      );
    },
  },
  {
    key: "orders",
    header: "Total Orders",
    align: "right",
    cell: (client) => <span className="font-mono">{formatNumber(client.orders_count ?? 0)}</span>,
  },
];

function ClientsPage() {
  const navigate = useNavigate();
  const user = useMeQuery().data;
  const isOnline = useOnlineStatus();
  const zones = useZonesQuery();
  const [tab, setTab] = useState<TypeTab>("all");
  const [zoneId, setZoneId] = useState(ALL_ZONES);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const query = useClientsQuery({
    page,
    search: search || undefined,
    client_type: tab === "all" ? undefined : tab,
    zone_id: zoneId === ALL_ZONES ? undefined : Number(zoneId),
  });
  const canManage = hasPermission(user, COF_PERMISSIONS.manageClients);
  const openClient = (client: ClientProfile) => void navigate({ to: "/sales/clients/$clientId", params: { clientId: String(client.id) } });

  const tabs: FilterTab<TypeTab>[] = [
    { value: "all", label: "All Clients" },
    { value: "direct", label: "Direct" },
    { value: "reseller", label: "Reseller" },
  ];

  const newButton = canManage && (
    <Button disabled={!isOnline} title={isOnline ? undefined : "Reconnect to add a client"} onClick={() => setCreating(true)}>
      <Plus />
      New Client
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Clients" description="Every client account, with how often and how recently they order." primaryAction={newButton} />

      <FilterTabs
        ariaLabel="Filter clients by type"
        value={tab}
        onChange={(next) => {
          setTab(next);
          setPage(1);
        }}
        tabs={tabs}
      />

      <FilterBar
        search={search}
        onSearchChange={(next) => {
          setSearch(next);
          setPage(1);
        }}
        searchPlaceholder="Search by name or email…"
        activeFilterCount={zoneId === ALL_ZONES ? 0 : 1}
        onClearFilters={() => {
          setZoneId(ALL_ZONES);
          setPage(1);
        }}
      >
        <SelectField
          value={zoneId}
          onChange={(value) => {
            setZoneId(value || ALL_ZONES);
            setPage(1);
          }}
          placeholder="Zone"
          triggerProps={{ className: "w-full md:w-52", "aria-label": "Zone" }}
          options={[{ value: ALL_ZONES, label: "All Zones" }, ...(zones.data ?? []).map((zone) => ({ value: String(zone.id), label: zone.name }))]}
        />
      </FilterBar>

      <DataList
        label="Clients"
        columns={COLUMNS}
        rows={query.data?.data}
        rowKey={(client) => client.id}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        isRefreshing={query.isFetching && query.isPlaceholderData}
        empty={
          search || zoneId !== ALL_ZONES
            ? { title: "No clients found", description: "Try a different name or zone." }
            : { title: "No clients yet", description: "Clients you add can order through the portal.", action: newButton || undefined }
        }
        onRowClick={openClient}
        rowActions={(client) => [{ label: "View Profile", icon: Eye, onClick: () => openClient(client) }]}
        footer={query.data && <Pagination meta={query.data.meta} onPageChange={setPage} />}
      />

      {creating && (
        <NewClientDialog
          chooseBranch={user ? seesAllBranches(user) : false}
          onCreated={(client) => {
            setCreating(false);
            openClient(client);
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}
