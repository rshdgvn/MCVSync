import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ClientInsightsTab } from "@/components/analytics/ClientInsightsTab";
import { ItemPerformanceTab } from "@/components/analytics/ItemPerformanceTab";
import { OverviewTab } from "@/components/analytics/OverviewTab";
import { ANALYTICS_PERIODS, PeriodSelect } from "@/components/analytics/PeriodSelect";
import { PageHeader } from "@/components/PageHeader";
import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { TabBar } from "@/components/TabBar";
import { requireRole } from "@/lib/rbac";
import type { AnalyticsPeriod } from "@/types/salesAnalytics";

type AnalyticsTab = "overview" | "clients" | "items";

interface AnalyticsSearch {
  tab?: Exclude<AnalyticsTab, "overview">;
  period?: Exclude<AnalyticsPeriod, "this_month">;
}

const TABS: { value: AnalyticsTab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "clients", label: "Client Insights" },
  { value: "items", label: "Item Performance" },
];

export const Route = createFileRoute("/_authenticated/sales/clients-analytics")({
  beforeLoad: requireRole("sales", "super_admin"),
  validateSearch: (search: Record<string, unknown>): AnalyticsSearch => {
    const period = ANALYTICS_PERIODS.find(({ value }) => value === search.period)?.value;
    return {
      tab: search.tab === "clients" || search.tab === "items" ? search.tab : undefined,
      period: period === "this_month" ? undefined : period,
    };
  },
  component: AnalyticsPage,
  errorComponent: RouteErrorFallback,
});

function AnalyticsPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const tab: AnalyticsTab = search.tab ?? "overview";
  const period: AnalyticsPeriod = search.period ?? "this_month";
  const show = (next: AnalyticsTab, nextPeriod: AnalyticsPeriod) =>
    void navigate({
      to: "/sales/clients-analytics",
      search: { tab: next === "overview" ? undefined : next, period: nextPeriod === "this_month" ? undefined : nextPeriod },
      replace: true,
    });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Analytics" description="Trends in orders, clients and items. What needs you today is on Home." />
      <TabBar
        ariaLabel="Analytics views"
        tabs={TABS}
        value={tab}
        onChange={(next) => show(next, period)}
        actions={tab !== "clients" && <PeriodSelect value={period} onChange={(next) => show(tab, next)} />}
      />
      {tab === "overview" && <OverviewTab period={period} />}
      {tab === "clients" && <ClientInsightsTab />}
      {tab === "items" && <ItemPerformanceTab key={period} period={period} />}
    </div>
  );
}
