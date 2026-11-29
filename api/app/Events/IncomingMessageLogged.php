<?php

namespace App\Events;

use Illuminate\Broadcasting\PrivateChannel;

class IncomingMessageLogged extends DocumentBroadcast
{
    public function __construct(
        public readonly int $messageId,
        public readonly int $branchId,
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
            'message_id' => $this->messageId,
            'branch_id' => $this->branchId,
            'changed_at' => $this->changedAt,
        ];
    }
}
