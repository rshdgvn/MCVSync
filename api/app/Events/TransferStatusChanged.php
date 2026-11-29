<?php

namespace App\Events;

use Illuminate\Broadcasting\PrivateChannel;

class TransferStatusChanged extends DocumentBroadcast
{
    public function __construct(
        public readonly int $transferId,
        public readonly int $requestingBranchId,
        public readonly int $fulfillingBranchId,
        public readonly string $status,
        public readonly string $changedAt,
    ) {
        $this->dontBroadcastToCurrentUser();
    }

    public function broadcastOn(): array
    {
        return [
            new PrivateChannel("branch.{$this->requestingBranchId}.purchasing"),
            new PrivateChannel("branch.{$this->fulfillingBranchId}.purchasing"),
        ];
    }

    public function broadcastWith(): array
    {
        return [
            'transfer_id' => $this->transferId,
            'requesting_branch_id' => $this->requestingBranchId,
            'fulfilling_branch_id' => $this->fulfillingBranchId,
            'status' => $this->status,
            'changed_at' => $this->changedAt,
        ];
    }
}
