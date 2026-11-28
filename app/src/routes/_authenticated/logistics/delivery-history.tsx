import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { DataList, type DataListColumn } from "@/components/DataList";
import { FormField, fieldA11yProps } from "@/components/FormField";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { dateRangeError } from "@/components/logistics/deliveryRules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDeliveryHistoryQuery } from "@/hooks/useLogistics";
import { formatDate } from "@/lib/format";
import { requireRole } from "@/lib/rbac";
import type { DeliveryRecord } from "@/types/logistics";

interface HistorySearch {
  from?: string;
  to?: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isoDate(value: unknown): string | undefined {
  return typeof value === "string" && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value)) ? value : undefined;
}

export const Route = createFileRoute("/_authenticated/logistics/delivery-history")({
  beforeLoad: requireRole("logistics", "sales", "admin", "super_admin"),
  validateSearch: (search: Record<string, unknown>): HistorySearch => ({ from: isoDate(search.from), to: isoDate(search.to) }),
  component: DeliveryHistoryPage,
  errorComponent: RouteErrorFallback,
});

const COLUMNS: DataListColumn<DeliveryRecord>[] = [
  { key: "date", header: "Delivery Date", mobile: "badge", cell: (record) => formatDate(record.delivery_date) },
  {
    key: "cof_number",
    header: "COF #",
    mobile: "title",
    cell: (record) => <span className="font-mono text-sm font-semibold md:text-xs">{record.cof_number}</span>,
  },
  { key: "client", header: "Client", mobile: "subtitle", cell: (record) => record.client_name },
  {
    key: "notes",
    header: "Notes",
    mobile: "subtitle",
    className: "max-w-80",
    cell: (record) => record.notes ?? <span className="hidden md:inline">—</span>,
  },
  { key: "received_by", header: "Received By", mobile: "meta", cell: (record) => record.received_by },
  { key: "confirmed_by", header: "Confirmed By", mobile: "meta", cell: (record) => record.confirmed_by ?? "—" },
];

function DeliveryHistoryPage() {
  const navigate = useNavigate();
  const { from, to } = Route.useSearch();
  const [page, setPage] = useState(1);
  const rangeError = dateRangeError(from, to);
  const query = useDeliveryHistoryQuery({ page, from, to }, rangeError === null);
  const isFiltered = Boolean(from || to);

  function filter(next: HistorySearch) {
    setPage(1);
    void navigate({ to: "/logistics/delivery-history", search: next, replace: true });
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Delivery History" description="Every confirmed delivery, newest first." />

      <div className="flex flex-col gap-2 md:flex-row md:items-start">
        <div className="grid grid-cols-2 items-start gap-2 md:w-96">
          <FormField label="From" htmlFor="history-from" layout="stacked">
            <Input
              {...fieldA11yProps("history-from")}
              type="date"
              max={to}
              value={from ?? ""}
              onChange={(event) => filter({ from: event.target.value || undefined, to })}
            />
          </FormField>
          <FormField label="To" htmlFor="history-to" layout="stacked" error={rangeError ?? undefined}>
            <Input
              {...fieldA11yProps("history-to", rangeError ?? undefined)}
              type="date"
              min={from}
              value={to ?? ""}
              onChange={(event) => filter({ from, to: event.target.value || undefined })}
            />
          </FormField>
        </div>
        {isFiltered && (
          <Button variant="outline" className="md:mt-6" onClick={() => filter({})}>
            Clear Dates
          </Button>
        )}
      </div>

      {rangeError === null && (
        <DataList
          label="Delivery history"
          columns={COLUMNS}
          rows={query.data?.data}
          rowKey={(record) => record.id}
          isPending={query.isPending}
          error={query.error}
          onRetry={() => void query.refetch()}
          isRefreshing={query.isFetching && query.isPlaceholderData}
          empty={
            isFiltered
              ? { title: "No deliveries in this range", description: "Try different dates." }
              : { title: "No deliveries yet", description: "Confirmed deliveries appear here." }
          }
          footer={query.data && <Pagination meta={query.data.meta} onPageChange={setPage} />}
        />
      )}
    </div>
  );
}
