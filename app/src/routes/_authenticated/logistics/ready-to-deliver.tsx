import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { Pagination } from "@/components/Pagination";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { ReadyOrderList } from "@/components/logistics/ReadyOrderList";
import { useReadyOrdersQuery } from "@/hooks/useLogistics";
import { requireRole } from "@/lib/rbac";

export const Route = createFileRoute("/_authenticated/logistics/ready-to-deliver")({
  beforeLoad: requireRole("logistics", "admin", "super_admin"),
  component: ReadyToDeliverPage,
  errorComponent: RouteErrorFallback,
});

function ReadyToDeliverPage() {
  const [page, setPage] = useState(1);
  const query = useReadyOrdersQuery({ page });
  const meta = query.data?.meta;

  if (meta && !query.isPlaceholderData && page > meta.last_page) {
    setPage(meta.last_page);
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Ready to Deliver" description="Longest waiting first. Confirm each order once the client has it." />
      <ReadyOrderList query={query} footer={meta && <Pagination meta={meta} onPageChange={setPage} />} />
    </div>
  );
}
