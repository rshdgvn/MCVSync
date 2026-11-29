<?php

namespace App\Events;

use Illuminate\Broadcasting\PrivateChannel;

class DiscrepancyChanged extends DocumentBroadcast
{
    /**
     * @param  array<int, int>  $branchIds
     */
    public function __construct(
        public readonly int $discrepancyId,
        public readonly string $referenceType,
        public readonly int $referenceId,
        public readonly array $branchIds,
        public readonly bool $resolved,
        public readonly string $changedAt,
    ) {
        $this->dontBroadcastToCurrentUser();
    }

    public function broadcastOn(): array
    {
        return array_map(fn (int $branchId) => new PrivateChannel("branch.{$branchId}.purchasing"), $this->branchIds);
    }

    public function broadcastWith(): array
    {
        return [
            'discrepancy_id' => $this->discrepancyId,
            'reference_type' => $this->referenceType,
            'reference_id' => $this->referenceId,
            'branch_id' => $this->branchIds[0],
            'resolved' => $this->resolved,
            'changed_at' => $this->changedAt,
        ];
    }
}
