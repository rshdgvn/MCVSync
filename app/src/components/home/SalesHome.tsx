import { Link, type LinkProps } from "@tanstack/react-router";
import { ChevronRight, ClipboardList, Contact, FilePlus2 } from "lucide-react";
import { AgingChip } from "@/components/AgingChip";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { NearExpiryDiscounts } from "@/components/home/NearExpiryDiscounts";
import { PageHeader } from "@/components/PageHeader";
import { SectionTitle } from "@/components/SectionTitle";
import { StatCard, StatCardGrid, StatCardSkeleton } from "@/components/StatCard";
import { shortCofLines } from "@/components/sales/cofRules";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSalesHomeQuery } from "@/hooks/useSalesFollowUps";
import { getErrorMessage } from "@/lib/errors";
import { daysSince, formatDate, formatMoney, formatNumber } from "@/lib/format";
import { seesAllBranches } from "@/lib/rbac";
import { cn } from "@/lib/utils";
import type { SalesHomeSummary } from "@/types/client";
import type { CofSummary } from "@/types/clientOrderForm";
import type { User } from "@/types/user";

type Severity = "urgent" | "soon" | "info";

interface ActionEntry {
  key: string;
  severity: Severity;
  title: string;
  context: string;
  since: string | null;
  actionLabel: string;
  link: Pick<LinkProps, "to" | "params" | "search">;
}

interface ActionGroup {
  key: string;
  label: string;
  count: number;
  link: Pick<LinkProps, "to" | "search">;
}

const SEVERITY_ORDER: Record<Severity, number> = { urgent: 0, soon: 1, info: 2 };
const SEVERITY_BORDER: Record<Severity, string> = { urgent: "border-l-danger", soon: "border-l-warning", info: "border-l-border" };
const ACTION_LIMIT = 10;
const WAIT_WARN_DAYS = 1;
const WAIT_DANGER_DAYS = 3;
const MORNING_ENDS = 12;
const AFTERNOON_ENDS = 18;

function greeting(name: string, now = new Date()): string {
  const hour = now.getHours();
  const part = hour < MORNING_ENDS ? "morning" : hour < AFTERNOON_ENDS ? "afternoon" : "evening";
  return `Good ${part}, ${name.split(" ")[0]}`;
}

function cofLink(cof: CofSummary): ActionEntry["link"] {
  return { to: "/sales/cofs/$cofId", params: { cofId: String(cof.id) } };
}

function dispatchEntry(cof: CofSummary): ActionEntry {
  const short = shortCofLines(cof.items ?? []).length;
  const shortText = `${short} ${short === 1 ? "line" : "lines"} short`;
  return cof.dispatch_hold
    ? {
        key: `hold-${cof.id}`,
        severity: "soon",
        title: `${cof.cof_number} is on hold`,
        context: `${cof.client?.name} · ${cof.dispatch_hold.note ?? shortText}`,
        since: cof.dispatch_hold.held_at,
        actionLabel: "Review",
        link: { to: "/sales/dispatch" },
      }
    : {
        key: `dispatch-${cof.id}`,
        severity: "urgent",
        title: `${cof.cof_number} is waiting for your dispatch decision`,
        context: `${cof.client?.name} · ${shortText}`,
        since: cof.picking_completed_at,
        actionLabel: "Review now",
        link: { to: "/sales/dispatch" },
      };
}

function buildEntries(summary: SalesHomeSummary): ActionEntry[] {
  return [
    ...summary.dispatch.data.map(dispatchEntry),
    ...summary.cancellation_requests.data.map(
      (cof): ActionEntry => ({
        key: `cancel-${cof.id}`,
        severity: "urgent",
        title: `${cof.client?.name} asked to cancel ${cof.cof_number}`,
        context: "Confirm to cancel, or decline to keep the order",
        since: cof.cancellation_requested_at,
        actionLabel: "Decide",
        link: { to: "/sales/cancellations" },
      }),
    ),
    ...summary.stale_messages.data.map(
      (message): ActionEntry => ({
        key: `message-${message.id}`,
        severity: "soon",
        title: `Order from ${message.client?.name} isn't a COF yet`,
        context: `Received by ${message.channel} over ${summary.thresholds.stale_message_hours} hours ago`,
        since: message.received_at,
        actionLabel: "Convert now",
        link: { to: "/sales/cofs/new", search: { message_id: message.id, client_id: message.client?.id } },
      }),
    ),
    ...summary.awaiting_pricing.data.map(
      (cof): ActionEntry => ({
        key: `pricing-${cof.id}`,
        severity: "soon",
        title: `${cof.cof_number} is waiting on Accounting pricing`,
        context: `${cof.client?.name} · can't be forwarded until every line is priced`,
        since: cof.created_at,
        actionLabel: "Follow up",
        link: cofLink(cof),
      }),
    ),
    ...summary.stale_revisions.data.map(
      (cof): ActionEntry => ({
        key: `revision-${cof.id}`,
        severity: "info",
        title: `${cof.client?.name} hasn't revised ${cof.cof_number}`,
        context: `Sent back over ${summary.thresholds.stale_revision_days} days ago`,
        since: cof.updated_at,
        actionLabel: "Follow up",
        link: cofLink(cof),
      }),
    ),
  ]
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || (a.since ?? "").localeCompare(b.since ?? ""))
    .slice(0, ACTION_LIMIT);
}

function buildGroups(summary: SalesHomeSummary): ActionGroup[] {
  const groups: ActionGroup[] = [
    { key: "dispatch", label: "Dispatch decisions", count: summary.dispatch.count, link: { to: "/sales/dispatch" } },
    { key: "cancellations", label: "Cancellation requests", count: summary.cancellation_requests.count, link: { to: "/sales/cancellations" } },
    { key: "messages", label: "Unconverted messages", count: summary.stale_messages.count, link: { to: "/sales/intake" } },
    { key: "pricing", label: "Awaiting pricing", count: summary.awaiting_pricing.count, link: { to: "/sales/cofs", search: { status: "pending_approval" } } },
    { key: "revisions", label: "Stale revisions", count: summary.stale_revisions.count, link: { to: "/sales/cofs", search: { status: "needs_revision" } } },
  ];
  return groups.filter((group) => group.count > 0);
}

export function SalesHome({ user }: { user: User }) {
  const query = useSalesHomeQuery();
  const summary = query.data;
  const entries = summary ? buildEntries(summary) : [];
  const groups = summary ? buildGroups(summary) : [];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={greeting(user.name)} description={`${user.branch?.name ?? "All branches"} · what needs you today, most urgent first.`} />

      <section aria-label="Immediate actions">
        <SectionTitle>Immediate Actions</SectionTitle>
        {query.isPending ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : query.isError || !summary ? (
          <div className="border border-border bg-card">
            <ErrorState message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} />
          </div>
        ) : entries.length === 0 ? (
          <div className="border border-border bg-card">
            <EmptyState title="All caught up" description="Dispatch decisions, cancellations and follow-ups appear here when they need you." />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <ul className="flex flex-col gap-2">
              {entries.map((entry) => (
                <li key={entry.key} className={cn("flex flex-col gap-2 border border-l-4 border-border bg-card px-4 py-3 md:flex-row md:items-center", SEVERITY_BORDER[entry.severity])}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-semibold text-foreground md:text-ui">{entry.title}</span>
                    <span className="truncate text-xs text-muted-foreground">{entry.context}</span>
                  </span>
                  <span className="flex items-center justify-between gap-3 md:justify-end">
                    {entry.since && daysSince(entry.since) > 0 && (
                      <AgingChip days={daysSince(entry.since)} warnAt={WAIT_WARN_DAYS} dangerAt={WAIT_DANGER_DAYS} />
                    )}
                    <Button size="sm" variant={entry.severity === "urgent" ? "default" : "outline"} render={<Link {...entry.link} />}>
                      {entry.actionLabel}
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
            <nav aria-label="All follow-ups" className="flex flex-wrap gap-x-4 gap-y-1">
              {groups.map((group) => (
                <Link key={group.key} {...group.link} className="inline-flex items-center gap-1 text-xs font-medium text-primary-hover hover:underline">
                  {group.label} ({formatNumber(group.count)})
                  <ChevronRight className="size-3" />
                </Link>
              ))}
            </nav>
          </div>
        )}
      </section>

      <NearExpiryDiscounts showBranch={seesAllBranches(user)} />

      <section aria-label="This week">
        <SectionTitle
          actions={
            <Link to="/sales/clients-analytics" className="inline-flex items-center gap-1 text-xs font-medium text-primary-hover hover:underline">
              View full Analytics
              <ChevronRight className="size-3" />
            </Link>
          }
        >
          This Week{summary ? ` · since ${formatDate(summary.this_week.since)}` : ""}
        </SectionTitle>
        <StatCardGrid className="lg:grid-cols-3">
          {summary ? (
            <>
              <StatCard label="Orders" value={formatNumber(summary.this_week.order_count)} sub="not counting cancelled" />
              <StatCard label="Order Value" value={formatMoney(summary.this_week.order_value)} sub="forwarded orders" />
              <StatCard
                label="Top Client"
                numeric={false}
                value={summary.this_week.top_client?.name ?? "—"}
                sub={summary.this_week.top_client ? formatMoney(summary.this_week.top_client.order_value) : "No forwarded orders yet"}
              />
            </>
          ) : (
            <>
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
            </>
          )}
        </StatCardGrid>
      </section>

      <section aria-label="Quick actions" className="flex flex-wrap gap-2">
        <Button render={<Link to="/sales/cofs/new" />}>
          <FilePlus2 />
          New COF
        </Button>
        <Button variant="outline" render={<Link to="/sales/cofs" />}>
          <ClipboardList />
          Client Order Forms
        </Button>
        <Button variant="outline" render={<Link to="/sales/clients" />}>
          <Contact />
          Clients
        </Button>
      </section>
    </div>
  );
}
