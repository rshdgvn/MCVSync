<?php

namespace App\Services;

use App\Models\Branch;
use App\Models\Employee;
use App\Models\TransferRequest;
use App\Services\Concerns\EnforcesActingBranch;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class TransferService
{
    use EnforcesActingBranch;

    public const LIST_RELATIONS = ['requestingBranch', 'fulfillingBranch', 'requestedBy.user'];

    public const DETAIL_RELATIONS = ['requestingBranch', 'fulfillingBranch', 'requestedBy.user', 'decidedBy.user', 'items.item.category', 'items.item.unit'];

    public function __construct(
        private readonly DocumentNumberGenerator $numbers,
        private readonly ReservationService $reservations,
        private readonly DocumentStatusNotifier $notifier,
    ) {}

    public const STATUSES = ['awaiting_approval', 'pending', 'shipped', 'closed', 'cancelled', 'declined'];

    private const CANCELLABLE_STATUSES = ['awaiting_approval', 'pending'];

    public function query(array $filters): Builder
    {
        return $this->filteredTransfers($filters)
            ->with(self::LIST_RELATIONS)
            ->withCount('items')
            ->when($filters['status'] ?? null, fn (Builder $query, string $status) => $query->where('status', $status))
            ->latest()
            ->orderByDesc('id');
    }

    public function statusCounts(array $filters): array
    {
        $totals = $this->filteredTransfers($filters)
            ->toBase()
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $counts = ['all' => (int) $totals->sum()];
        foreach (self::STATUSES as $status) {
            $counts[$status] = (int) ($totals[$status] ?? 0);
        }

        return $counts;
    }

    private function filteredTransfers(array $filters): Builder
    {
        return TransferRequest::query()
            ->when($filters['search'] ?? null, function (Builder $query, string $search) {
                $pattern = '%'.$search.'%';
                $query->where(fn (Builder $inner) => $inner
                    ->whereLike('transfer_number', $pattern)
                    ->orWhereHas('requestingBranch', fn (Builder $branch) => $branch->whereLike('name', $pattern))
                    ->orWhereHas('fulfillingBranch', fn (Builder $branch) => $branch->whereLike('name', $pattern)));
            })
            ->when($filters['requesting_branch_id'] ?? null, fn (Builder $query, int $branchId) => $query->where('requesting_branch_id', $branchId))
            ->when($filters['fulfilling_branch_id'] ?? null, fn (Builder $query, int $branchId) => $query->where('fulfilling_branch_id', $branchId));
    }

    public function create(array $data, array $items, Employee $requestedBy, ?int $actingBranchId): TransferRequest
    {
        $requestingBranchId = $this->toBranchId($actingBranchId ?? ($data['requesting_branch_id'] ?? null));
        $mainBranchId = $this->toBranchId(Branch::where('is_main', true)->value('id'));

        $this->assertValidRoute($requestingBranchId, $mainBranchId);

        return DB::transaction(function () use ($data, $items, $requestedBy, $requestingBranchId, $mainBranchId) {
            $transfer = TransferRequest::create([
                'transfer_number' => $this->numbers->next(TransferRequest::class, 'transfer_number', 'TR'),
                'requesting_branch_id' => $requestingBranchId,
                'fulfilling_branch_id' => $mainBranchId,
                'status' => 'awaiting_approval',
                'requested_by' => $requestedBy->id,
                'remarks' => $data['remarks'] ?? null,
            ]);

            $transfer->items()->createMany(array_map(fn (array $item) => [
                'item_id' => $item['item_id'],
                'quantity_requested' => $item['quantity'],
            ], $items));
            $this->notifier->transferChanged($transfer);

            return $transfer;
        });
    }

    public function approve(TransferRequest $transfer, Employee $decidedBy, ?int $actingBranchId): TransferRequest
    {
        return $this->decide($transfer, $decidedBy, $actingBranchId, ['status' => 'pending']);
    }

    public function decline(TransferRequest $transfer, Employee $decidedBy, ?int $actingBranchId, string $reason): TransferRequest
    {
        return $this->decide($transfer, $decidedBy, $actingBranchId, ['status' => 'declined', 'decline_reason' => $reason]);
    }

    private function decide(TransferRequest $transfer, Employee $decidedBy, ?int $actingBranchId, array $changes): TransferRequest
    {
        $this->ensureActingBranch($actingBranchId, $transfer->fulfilling_branch_id, 'Only the main branch can approve or decline this request.');

        return DB::transaction(function () use ($transfer, $decidedBy, $changes) {
            $locked = $this->lock($transfer);

            if ($locked->status !== 'awaiting_approval') {
                throw ValidationException::withMessages([
                    'status' => 'This request has already been decided.',
                ]);
            }

            $locked->update([...$changes, 'decided_by' => $decidedBy->id, 'decided_at' => now()]);
            $this->notifier->transferChanged($locked);

            return $locked;
        });
    }

    public function ship(TransferRequest $transfer, ?int $actingBranchId): TransferRequest
    {
        $this->assertPending($transfer, 'Only a pending transfer can be shipped.');
        $this->ensureActingBranch($actingBranchId, $transfer->fulfilling_branch_id, 'Only the main branch can ship this transfer.');

        return DB::transaction(function () use ($transfer) {
            $this->lock($transfer);

            $hasUnpickedLine = $transfer->items()->whereColumn('quantity_picked', '<', 'quantity_requested')->exists();

            if ($hasUnpickedLine) {
                throw ValidationException::withMessages([
                    'status' => 'Every line must be fully picked before the transfer can ship.',
                ]);
            }

            $transfer->update(['status' => 'shipped', 'shipped_at' => now()]);
            $this->notifier->transferChanged($transfer);

            return $transfer;
        });
    }

    public function cancel(TransferRequest $transfer, ?int $actingBranchId): TransferRequest
    {
        $this->ensureActingBranch($actingBranchId, $transfer->requesting_branch_id, 'Only the requesting branch can cancel this transfer.');

        return DB::transaction(function () use ($transfer) {
            $locked = $this->lock($transfer);

            if (! in_array($locked->status, self::CANCELLABLE_STATUSES, true)) {
                throw ValidationException::withMessages([
                    'status' => 'Only a transfer that is awaiting approval or pending can be cancelled.',
                ]);
            }

            if ($transfer->items()->where('quantity_picked', '>', 0)->exists()) {
                throw ValidationException::withMessages([
                    'status' => 'Picking has already started, so this transfer can no longer be cancelled.',
                ]);
            }

            $this->reservations->releaseAllFor($transfer->getMorphClass(), $transfer->id);
            $locked->update(['status' => 'cancelled']);
            $this->notifier->transferChanged($locked);

            return $locked;
        });
    }

    private function assertValidRoute(?int $requestingBranchId, ?int $mainBranchId): void
    {
        if ($requestingBranchId === null) {
            throw ValidationException::withMessages([
                'requesting_branch_id' => 'Choose the branch that is requesting the stock.',
            ]);
        }

        if ($mainBranchId === null) {
            throw ValidationException::withMessages([
                'requesting_branch_id' => 'No main branch is configured to fulfill transfers.',
            ]);
        }

        if ($requestingBranchId === $mainBranchId) {
            throw ValidationException::withMessages([
                'requesting_branch_id' => 'The main branch fulfills transfers and cannot request one.',
            ]);
        }
    }

    private function toBranchId(int|string|null $branchId): ?int
    {
        return $branchId === null ? null : (int) $branchId;
    }

    private function assertPending(TransferRequest $transfer, string $message): void
    {
        if ($transfer->status !== 'pending') {
            throw ValidationException::withMessages(['status' => $message]);
        }
    }

    private function lock(TransferRequest $transfer): TransferRequest
    {
        return $transfer->newQueryWithoutScopes()->whereKey($transfer->id)->lockForUpdate()->firstOrFail();
    }
}
