<?php

namespace App\Events;

use Illuminate\Broadcasting\PrivateChannel;

class PaymentStatusChanged extends DocumentBroadcast
{
    public function __construct(
        public readonly int $paymentId,
        public readonly ?int $cofId,
        public readonly ?int $branchId,
        public readonly ?int $clientId,
        public readonly string $status,
        public readonly string $changedAt,
    ) {
        $this->dontBroadcastToCurrentUser();
    }

    public function broadcastOn(): array
    {
        return [
            new PrivateChannel('payments'),
            ...($this->branchId === null ? [] : [new PrivateChannel("branch.{$this->branchId}.orders")]),
        ];
    }

    public function broadcastWith(): array
    {
        return [
            'payment_id' => $this->paymentId,
            'cof_id' => $this->cofId,
            'branch_id' => $this->branchId,
            'client_id' => $this->clientId,
            'status' => $this->status,
            'changed_at' => $this->changedAt,
        ];
    }
}
