import type { ReactNode } from "react";
import { DetailCard } from "@/components/DetailFields";
import { EmptyState } from "@/components/EmptyState";

export interface RankRow {
  key: number;
  label: ReactNode;
  detail: string;
  value: ReactNode;
  share?: number;
}

interface RankListProps {
  title: string;
  rows: RankRow[];
  emptyTitle: string;
  emptyDescription: string;
}

export function RankList({ title, rows, emptyTitle, emptyDescription }: RankListProps) {
  return (
    <DetailCard title={title}>
      {rows.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <ol aria-label={title} className="flex flex-col divide-y divide-border-subtle">
          {rows.map((row) => (
            <li key={row.key} className="flex flex-col gap-1 py-2">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-sm font-medium md:text-ui">{row.label}</span>
                <span className="shrink-0 font-mono text-sm font-semibold tabular-nums md:text-ui">{row.value}</span>
              </span>
              {row.share !== undefined && (
                <span aria-hidden="true" className="h-1 w-full bg-muted">
                  <span className="block h-full bg-primary" style={{ width: `${row.share}%` }} />
                </span>
              )}
              <span className="text-xs text-muted-foreground">{row.detail}</span>
            </li>
          ))}
        </ol>
      )}
    </DetailCard>
  );
}
