<?php

namespace App\Events;

use Illuminate\Broadcasting\PrivateChannel;

class ClientOrderFormStatusChanged extends DocumentBroadcast
{
    public function __construct(
        public readonly int $cofId,
        public readonly int $branchId,
        public readonly int $clientId,
        public readonly string $status,
        public readonly bool $cancellationRequested,
        public readonly bool $dispatchHold,
        public readonly bool $pickingCompleted,
        public readonly string $changedAt,
    ) {
        $this->dontBroadcastToCurrentUser();
    }

    public function broadcastOn(): array
    {
        return [new PrivateChannel("branch.{$this->branchId}.orders")];
    }

    public function broadcastWith(): array
    {
        return [
            'cof_id' => $this->cofId,
            'branch_id' => $this->branchId,
            'client_id' => $this->clientId,
            'status' => $this->status,
            'flags' => [
                'cancellation_requested' => $this->cancellationRequested,
                'dispatch_hold' => $this->dispatchHold,
                'picking_completed' => $this->pickingCompleted,
            ],
            'changed_at' => $this->changedAt,
        ];
    }
}
