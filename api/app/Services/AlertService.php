<?php

namespace App\Services;

use App\Models\Batch;
use App\Models\Scopes\BranchScope;
use App\Support\BusinessDate;
use App\Support\ExpiryDiscount;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Owns the two live alert queries from the Inventory Module spec (Section
 * 5). Neither is a scheduled job that recomputes and stores a flag — both
 * run against the indexed paths live, so the result is never stale.
 */
class AlertService
{
    /**
     * Every active batch whose expiry falls within its item's own
     * threshold (or the config-backed default when the item doesn't set
     * one). SQLite runs the test suite and Postgres runs production, and
     * they have no shared date-difference function.
     */
    public function expiringBatches(?int $branchId, int $perPage = 15): LengthAwarePaginator
    {
        return $this->expiringBatchesQuery($branchId)
            ->orderBy('batches.expiry_date')
            ->select('batches.*')
            ->with(['item.category', 'item.unit', 'branch'])
            ->paginate($perPage);
    }

    public function expiringItemsByBranch(?int $branchId, int $perPage = 15): LengthAwarePaginator
    {
        return $this->itemsByBranch($this->expiringBatchesQuery($branchId), $perPage);
    }

    public function discountableItemsByBranch(?int $branchId, int $perPage = 15): LengthAwarePaginator
    {
        $sellable = $this->expiringBatchesQuery($branchId)
            ->where('items.is_active', true)
            ->where('batches.quantity', '>', 0)
            ->whereRaw($this->daysUntilExpirySql().' BETWEEN 0 AND ?', [BusinessDate::todayString(), ExpiryDiscount::longestWindow()]);

        return $this->itemsByBranch($sellable, $perPage);
    }

    private function itemsByBranch(EloquentBuilder $batches, int $perPage): LengthAwarePaginator
    {
        return $batches
            ->join('branches', 'branches.id', '=', 'batches.branch_id')
            ->groupBy('items.id', 'items.name', 'items.sku', 'branches.id', 'branches.name', 'is_expired')
            ->selectRaw(
                'items.id as item_id, items.name as item_name, items.sku, branches.id as branch_id, branches.name as branch_name, CASE WHEN '.$this->daysUntilExpirySql().' < 0 THEN 1 ELSE 0 END as is_expired, MIN('.$this->daysUntilExpirySql().') as days_remaining',
                [BusinessDate::todayString(), BusinessDate::todayString()],
            )
            ->orderBy('days_remaining')
            ->orderBy('items.name')
            ->orderBy('branches.id')
            ->toBase()
            ->paginate($perPage);
    }

    private function expiringBatchesQuery(?int $branchId): EloquentBuilder
    {
        return Batch::query()
            ->withoutGlobalScope(BranchScope::class)
            ->join('items', 'items.id', '=', 'batches.item_id')
            ->where('batches.status', 'active')
            ->whereNotNull('batches.expiry_date')
            ->whereRaw(
                $this->daysUntilExpirySql().' <= COALESCE(items.expiry_alert_threshold_days, ?)',
                [BusinessDate::todayString(), config('inventory.default_expiry_alert_threshold_days')],
            )
            ->when($branchId !== null, fn ($query) => $query->where('batches.branch_id', $branchId));
    }

    private function daysUntilExpirySql(): string
    {
        return match (DB::connection()->getDriverName()) {
            'pgsql' => '(batches.expiry_date - CAST(? AS date))',
            default => 'CAST(julianday(batches.expiry_date) - julianday(?) AS INTEGER)',
        };
    }

    /**
     * Items whose computed available stock (Section 3) has dropped to or
     * below their reorder point. Computed entirely in SQL via joined
     * per-item-per-branch sums — never loads batches/reservations into
     * memory to do the arithmetic in PHP.
     */
    public function lowStockItems(?int $branchId, int $perPage = 15): LengthAwarePaginator
    {
        return $this->lowStockQuery($branchId)
            ->orderByRaw('(COALESCE(batch_sums.qty, 0) - COALESCE(reservation_sums.qty, 0)) ASC')
            ->paginate($perPage);
    }

    public function lowStockSummary(?int $branchId): array
    {
        $totals = DB::query()
            ->fromSub($this->lowStockQuery($branchId), 'low_stock')
            ->selectRaw('COUNT(*) as low_stock, SUM(CASE WHEN available <= 0 THEN 1 ELSE 0 END) as out_of_stock')
            ->first();

        return ['low_stock' => (int) $totals->low_stock, 'out_of_stock' => (int) $totals->out_of_stock];
    }

    private function lowStockQuery(?int $branchId): Builder
    {
        $batchSums = DB::table('batches')
            ->select('item_id', 'branch_id', DB::raw('SUM(quantity) as qty'))
            ->where('status', 'active')
            ->groupBy('item_id', 'branch_id');

        $reservationSums = DB::table('stock_reservations')
            ->select('item_id', 'branch_id', DB::raw('SUM(quantity) as qty'))
            ->where('status', 'active')
            ->groupBy('item_id', 'branch_id');

        return DB::table('items')
            ->crossJoin('branches')
            ->leftJoinSub($batchSums, 'batch_sums', function ($join) {
                $join->on('batch_sums.item_id', '=', 'items.id')
                    ->on('batch_sums.branch_id', '=', 'branches.id');
            })
            ->leftJoinSub($reservationSums, 'reservation_sums', function ($join) {
                $join->on('reservation_sums.item_id', '=', 'items.id')
                    ->on('reservation_sums.branch_id', '=', 'branches.id');
            })
            ->whereNotNull('items.reorder_point')
            ->where('items.is_active', true)
            ->when($branchId !== null, fn ($query) => $query->where('branches.id', $branchId))
            ->whereRaw('(COALESCE(batch_sums.qty, 0) - COALESCE(reservation_sums.qty, 0)) <= items.reorder_point')
            ->selectRaw(
                'items.id as item_id, items.name as item_name, items.sku, items.reorder_point, '.
                'branches.id as branch_id, branches.name as branch_name, '.
                '(COALESCE(batch_sums.qty, 0) - COALESCE(reservation_sums.qty, 0)) as available',
            );
    }
}
