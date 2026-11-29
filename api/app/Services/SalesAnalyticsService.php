<?php

namespace App\Services;

use App\Models\ClientOrderForm;
use App\Support\BusinessDate;
use App\Support\BusinessPeriod;
use App\Support\SqlDuration;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

class SalesAnalyticsService
{
    public const CLIENT_SORTS = ['value', 'orders', 'overdue'];

    public const ITEM_SORTS = ['best', 'slow'];

    private const TREND_MONTHS = 6;

    private const TREND_WEEKS = 8;

    private const TOP_LIMIT = 5;

    private const QUIET_AFTER_DAYS = 30;

    private const SECONDS_PER_DAY = 86400;

    public function overview(BusinessPeriod $period): array
    {
        return [
            'period' => $period->describe(),
            'summary' => $this->summary($period),
            'weekly' => $this->weeklyTrend(),
            'sources' => $this->sources($period),
            'monthly' => $this->monthlyTrend(),
            'top_clients' => $this->topClients($period),
            'top_items' => $this->topItems($period),
            'quiet_clients' => $this->quietClients(),
        ];
    }

    public function clientInsights(?string $search, string $sort, int $perPage): LengthAwarePaginator
    {
        $sinceLast = SqlDuration::secondsBetween('MAX(cof.created_at)', 'CAST(? AS '.$this->timestampType().')');
        $span = SqlDuration::secondsBetween('MIN(cof.created_at)', 'MAX(cof.created_at)');
        $lifetime = $this->placeholders(ClientService::LIFETIME_VALUE_STATUSES);
        $now = BusinessPeriod::stored(CarbonImmutable::now());

        $query = DB::table('clients')
            ->join('users', 'users.id', '=', 'clients.user_id')
            ->leftJoin('zones', 'zones.id', '=', 'clients.zone_id')
            ->leftJoin('client_order_forms as cof', function ($join) {
                $join->on('cof.client_id', '=', 'clients.id')->where('cof.order_status', '!=', 'cancelled');
                $this->inBranch($join);
            })
            ->leftJoin('client_order_form_items as line', 'line.client_order_form_id', '=', 'cof.id')
            ->when(app()->bound('currentBranchId'), fn ($clients) => $clients->where('clients.branch_id', app('currentBranchId')))
            ->when($search, fn ($clients, string $term) => $clients->whereLike('users.name', '%'.$term.'%'))
            ->groupBy('clients.id', 'users.name', 'clients.client_type', 'zones.name')
            ->selectRaw(
                "clients.id as client_id, users.name, clients.client_type, zones.name as zone, COUNT(DISTINCT cof.id) as order_count, COALESCE(SUM(CASE WHEN cof.order_status IN ({$lifetime}) THEN line.total ELSE 0 END), 0) as lifetime_value, MAX(cof.created_at) as last_order_at, {$span} as span_seconds, {$sinceLast} as seconds_since_last",
                [...ClientService::LIFETIME_VALUE_STATUSES, $now],
            );

        $ranked = DB::query()
            ->fromSub($query, 'client_stats')
            ->selectRaw('client_stats.*, CASE WHEN order_count > 1 AND span_seconds > 0 THEN seconds_since_last * (order_count - 1) / span_seconds END as overdue_ratio');

        $sorted = DB::query()->fromSub($ranked, 'ranked_clients');
        match ($sort) {
            'orders' => $sorted->orderByDesc('order_count'),
            'overdue' => $sorted->orderByRaw('overdue_ratio IS NULL')->orderByDesc('overdue_ratio'),
            default => $sorted->orderByDesc('lifetime_value'),
        };

        return $sorted->orderBy('name')->orderBy('client_id')->paginate($perPage)->through(fn ($row) => $this->clientRow($row));
    }

    public function itemPerformance(BusinessPeriod $period, ?string $search, string $sort, int $perPage): LengthAwarePaginator
    {
        [$from, $until] = $period->current();
        [$previousFrom, $previousUntil] = $period->previous();
        $within = 'CASE WHEN cof.created_at >= ? AND cof.created_at < ? THEN';

        $sales = $this->billedLines()
            ->groupBy('line.item_id')
            ->selectRaw(
                "line.item_id, SUM({$within} line.quantity ELSE 0 END) as quantity, SUM({$within} line.quantity ELSE 0 END) as previous_quantity, COUNT(DISTINCT {$within} cof.id END) as order_count, SUM({$within} line.total ELSE 0 END) as order_value, MAX(cof.created_at) as last_ordered_at",
                [$from, $until, $previousFrom, $previousUntil, $from, $until, $from, $until],
            );

        $items = DB::table('items')
            ->leftJoin('categories', 'categories.id', '=', 'items.category_id')
            ->leftJoinSub($sales, 'sales', 'sales.item_id', '=', 'items.id')
            ->where('items.is_active', true)
            ->when($search, fn ($query, string $term) => $query->where(fn ($inner) => $inner
                ->whereLike('items.name', '%'.$term.'%')
                ->orWhereLike('items.sku', '%'.$term.'%')))
            ->selectRaw('items.id as item_id, items.name, items.sku, categories.name as category, COALESCE(sales.quantity, 0) as quantity, COALESCE(sales.previous_quantity, 0) as previous_quantity, COALESCE(sales.order_count, 0) as order_count, COALESCE(sales.order_value, 0) as order_value, sales.last_ordered_at');

        $sorted = DB::query()->fromSub($items, 'item_stats');
        $sort === 'slow'
            ? $sorted->orderBy('quantity')->orderByRaw('last_ordered_at IS NOT NULL')->orderBy('last_ordered_at')
            : $sorted->orderByDesc('quantity')->orderByDesc('order_value');

        return $sorted->orderBy('name')->orderBy('item_id')->paginate($perPage)->through(fn ($row) => [
            'item_id' => (int) $row->item_id,
            'name' => $row->name,
            'sku' => $row->sku,
            'category' => $row->category,
            'quantity' => (int) $row->quantity,
            'previous_quantity' => (int) $row->previous_quantity,
            'order_count' => (int) $row->order_count,
            'order_value' => round((float) $row->order_value, 2),
            'last_ordered_at' => $this->iso($row->last_ordered_at),
        ]);
    }

    private function clientRow(object $row): array
    {
        $orders = (int) $row->order_count;
        $average = $orders > 1 ? round((float) $row->span_seconds / self::SECONDS_PER_DAY / ($orders - 1), 1) : null;
        $daysSinceLast = $orders > 0 ? (int) floor((float) $row->seconds_since_last / self::SECONDS_PER_DAY) : null;

        return [
            'client_id' => (int) $row->client_id,
            'name' => $row->name,
            'client_type' => $row->client_type,
            'zone' => $row->zone,
            'order_count' => $orders,
            'lifetime_value' => round((float) $row->lifetime_value, 2),
            'average_order_interval_days' => $average,
            'days_since_last_order' => $daysSinceLast,
            'last_order_at' => $this->iso($row->last_order_at),
            'overdue_ratio' => $average && $daysSinceLast !== null ? round($daysSinceLast / $average, 2) : null,
        ];
    }

    private function summary(BusinessPeriod $period): array
    {
        $current = $this->figures(...$period->current());
        $previous = $this->figures(...$period->previous());

        return collect($current)
            ->map(fn ($value, string $figure) => ['current' => $value, 'previous' => $previous[$figure]])
            ->all();
    }

    /**
     * @return array{orders: int, order_value: float, average_fulfillment_hours: ?float, discrepancy_rate: ?float}
     */
    private function figures(string $from, string $until): array
    {
        $fulfillment = $this->orders()
            ->join('deliveries', 'deliveries.client_order_form_id', '=', 'cof.id')
            ->where('deliveries.created_at', '>=', $from)
            ->where('deliveries.created_at', '<', $until)
            ->whereNotNull('cof.forwarded_at')
            ->selectRaw('AVG('.SqlDuration::secondsBetween('cof.forwarded_at', 'deliveries.created_at').') as seconds')
            ->value('seconds');

        $picked = $this->orders()
            ->where('cof.picking_completed_at', '>=', $from)
            ->where('cof.picking_completed_at', '<', $until)
            ->selectRaw(
                'COUNT(*) as picked, SUM(CASE WHEN EXISTS (SELECT 1 FROM discrepancies WHERE discrepancies.reference_type = ? AND discrepancies.reference_id = cof.id) THEN 1 ELSE 0 END) as with_discrepancy',
                [(new ClientOrderForm)->getMorphClass()],
            )
            ->first();

        return [
            'orders' => $this->orders()->where('cof.created_at', '>=', $from)->where('cof.created_at', '<', $until)->count(),
            'order_value' => round((float) $this->billedLines()->where('cof.created_at', '>=', $from)->where('cof.created_at', '<', $until)->sum('line.total'), 2),
            'average_fulfillment_hours' => $fulfillment === null ? null : round((float) $fulfillment / 3600, 1),
            'discrepancy_rate' => (int) $picked->picked === 0 ? null : round((int) $picked->with_discrepancy / (int) $picked->picked * 100, 1),
        ];
    }

    /**
     * @return array{portal: int, manual: int}
     */
    private function sources(BusinessPeriod $period): array
    {
        [$from, $until] = $period->current();
        $totals = $this->orders()
            ->where('cof.created_at', '>=', $from)
            ->where('cof.created_at', '<', $until)
            ->groupBy('cof.source_type')
            ->selectRaw('cof.source_type, COUNT(*) as total')
            ->pluck('total', 'source_type');

        return ['portal' => (int) ($totals['portal'] ?? 0), 'manual' => (int) ($totals['manual'] ?? 0)];
    }

    private function weeklyTrend(): array
    {
        $first = BusinessDate::today()->startOfWeek(CarbonImmutable::MONDAY)->subWeeks(self::TREND_WEEKS - 1);
        $starts = array_map(fn (int $offset) => $first->addWeeks($offset), range(0, self::TREND_WEEKS - 1));

        return array_map(
            fn (CarbonImmutable $start, array $bucket) => ['week_start' => $start->toDateString(), ...$bucket],
            $starts,
            $this->volumeFrom($starts),
        );
    }

    private function monthlyTrend(): array
    {
        $first = BusinessDate::today()->startOfMonth()->subMonths(self::TREND_MONTHS - 1);
        $starts = array_map(fn (int $offset) => $first->addMonths($offset), range(0, self::TREND_MONTHS - 1));

        return array_map(
            fn (CarbonImmutable $start, array $bucket) => ['month' => $start->format('Y-m'), ...$bucket],
            $starts,
            $this->volumeFrom($starts),
        );
    }

    /**
     * @param  array<int, CarbonImmutable>  $starts
     * @return array<int, array{order_count: int, order_value: float}>
     */
    private function volumeFrom(array $starts): array
    {
        $bounds = array_map(BusinessPeriod::stored(...), $starts);
        $later = array_slice($bounds, 1);
        $bucket = 'CASE '.implode(' ', array_map(fn (int $index) => "WHEN cof.created_at < ? THEN {$index}", array_keys($later))).' ELSE '.count($later).' END';
        $billed = $this->placeholders(ClientOrderForm::BILLED_STATUSES);

        $rows = $this->orders()
            ->where('cof.created_at', '>=', $bounds[0])
            ->leftJoin('client_order_form_items as line', 'line.client_order_form_id', '=', 'cof.id')
            ->groupBy('bucket')
            ->selectRaw(
                "{$bucket} as bucket, COUNT(DISTINCT cof.id) as order_count, COALESCE(SUM(CASE WHEN cof.order_status IN ({$billed}) THEN line.total ELSE 0 END), 0) as order_value",
                [...$later, ...ClientOrderForm::BILLED_STATUSES],
            )
            ->get()
            ->keyBy('bucket');

        return array_map(fn (int $index) => [
            'order_count' => (int) ($rows[$index]->order_count ?? 0),
            'order_value' => round((float) ($rows[$index]->order_value ?? 0), 2),
        ], array_keys($bounds));
    }

    private function topClients(BusinessPeriod $period): array
    {
        [$from, $until] = $period->current();

        return $this->billedLines()
            ->where('cof.created_at', '>=', $from)
            ->where('cof.created_at', '<', $until)
            ->join('clients', 'clients.id', '=', 'cof.client_id')
            ->join('users', 'users.id', '=', 'clients.user_id')
            ->groupBy('clients.id', 'users.name')
            ->selectRaw('clients.id as client_id, users.name, COUNT(DISTINCT cof.id) as order_count, COALESCE(SUM(line.total), 0) as order_value')
            ->orderByDesc('order_value')
            ->orderBy('clients.id')
            ->limit(self::TOP_LIMIT)
            ->get()
            ->map(fn ($row) => [
                'client_id' => (int) $row->client_id,
                'name' => $row->name,
                'order_count' => (int) $row->order_count,
                'order_value' => round((float) $row->order_value, 2),
            ])
            ->all();
    }

    private function topItems(BusinessPeriod $period): array
    {
        [$from, $until] = $period->current();

        return $this->billedLines()
            ->where('cof.created_at', '>=', $from)
            ->where('cof.created_at', '<', $until)
            ->join('items', 'items.id', '=', 'line.item_id')
            ->groupBy('items.id', 'items.name', 'items.sku')
            ->selectRaw('items.id as item_id, items.name, items.sku, SUM(line.quantity) as total_quantity, COUNT(DISTINCT cof.id) as order_count')
            ->orderByDesc('total_quantity')
            ->orderBy('items.id')
            ->limit(self::TOP_LIMIT)
            ->get()
            ->map(fn ($row) => [
                'item_id' => (int) $row->item_id,
                'name' => $row->name,
                'sku' => $row->sku,
                'total_quantity' => (int) $row->total_quantity,
                'order_count' => (int) $row->order_count,
            ])
            ->all();
    }

    private function quietClients(): array
    {
        $cutoff = BusinessPeriod::stored(BusinessDate::today()->subDays(self::QUIET_AFTER_DAYS - 1));

        return $this->orders()
            ->join('clients', 'clients.id', '=', 'cof.client_id')
            ->join('users', 'users.id', '=', 'clients.user_id')
            ->groupBy('clients.id', 'users.name')
            ->havingRaw('MAX(cof.created_at) < ?', [$cutoff])
            ->selectRaw('clients.id as client_id, users.name, MAX(cof.created_at) as last_order_at')
            ->orderByRaw('MAX(cof.created_at)')
            ->get()
            ->map(fn ($row) => [
                'client_id' => (int) $row->client_id,
                'name' => $row->name,
                'last_order_at' => $this->iso($row->last_order_at),
                'days_since_last_order' => -BusinessDate::daysFromToday($this->businessDay($row->last_order_at)),
            ])
            ->all();
    }

    private function orders(): Builder
    {
        return $this->inBranch(DB::table('client_order_forms as cof')->where('cof.order_status', '!=', 'cancelled'));
    }

    private function billedLines(): Builder
    {
        return $this->orders()
            ->whereIn('cof.order_status', ClientOrderForm::BILLED_STATUSES)
            ->join('client_order_form_items as line', 'line.client_order_form_id', '=', 'cof.id');
    }

    /**
     * @template TQuery of Builder
     *
     * @param  TQuery  $query
     * @return TQuery
     */
    private function inBranch(Builder $query): Builder
    {
        return app()->bound('currentBranchId') ? $query->where('cof.branch_id', app('currentBranchId')) : $query;
    }

    /**
     * @param  array<int, string>  $values
     */
    private function placeholders(array $values): string
    {
        return implode(', ', array_fill(0, count($values), '?'));
    }

    private function timestampType(): string
    {
        return DB::connection()->getDriverName() === 'pgsql' ? 'timestamp' : 'text';
    }

    private function parse(string $stored): CarbonImmutable
    {
        return CarbonImmutable::parse($stored, config('app.timezone'));
    }

    private function iso(?string $stored): ?string
    {
        return $stored === null ? null : $this->parse($stored)->toIso8601String();
    }

    private function businessDay(string $stored): string
    {
        return $this->parse($stored)->setTimezone(config('mcvsync.business_timezone'))->toDateString();
    }
}
