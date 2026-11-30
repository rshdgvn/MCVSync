<?php

namespace App\Events;

use Illuminate\Broadcasting\PrivateChannel;

class PurchaseOrderStatusChanged extends DocumentBroadcast
{
    public function __construct(
        public readonly int $purchaseOrderId,
        public readonly int $branchId,
        public readonly string $status,
        public readonly string $source,
        public readonly string $changedAt,
    ) {
        if ($status !== 'draft') {
            $this->dontBroadcastToCurrentUser();
        }
    }

    public function broadcastOn(): array
    {
        return [new PrivateChannel("branch.{$this->branchId}.purchasing")];
    }

    public function broadcastWith(): array
    {
        return [
            'purchase_order_id' => $this->purchaseOrderId,
            'branch_id' => $this->branchId,
            'status' => $this->status,
            'source' => $this->source,
            'changed_at' => $this->changedAt,
        ];
    }
}
