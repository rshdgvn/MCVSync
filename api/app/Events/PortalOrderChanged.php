<?php

namespace App\Events;

use Illuminate\Broadcasting\PrivateChannel;

class PortalOrderChanged extends DocumentBroadcast
{
    public function __construct(
        public readonly int $cofId,
        public readonly int $clientId,
        public readonly string $status,
        public readonly bool $cancellationRequested,
        public readonly string $changedAt,
    ) {
        $this->dontBroadcastToCurrentUser();
    }

    public function broadcastOn(): array
    {
        return [new PrivateChannel("client.{$this->clientId}.orders")];
    }

    public function broadcastWith(): array
    {
        return [
            'cof_id' => $this->cofId,
            'status' => $this->status,
            'cancellation_requested' => $this->cancellationRequested,
            'changed_at' => $this->changedAt,
        ];
    }
}
