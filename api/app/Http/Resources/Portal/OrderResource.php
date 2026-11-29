<?php

namespace App\Http\Resources\Portal;

use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class OrderResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $payment = $this->relationLoaded('payments') ? $this->payments->sortByDesc('id')->first() : null;

        $submission = $this->relationLoaded('submission') && $this->isFromPortal() ? $this->submission : null;

        return [
            'id' => $this->id,
            'order_number' => $this->cof_number,
            'delivery_receipt_number' => $this->dr_number,
            'order_status' => $this->order_status,
            'payment_status' => $payment?->status,
            'payment_due_date' => $payment?->expected_payment_date?->toDateString(),
            'cancellation_requested' => $this->cancellation_requested,
            'cancellation_requested_at' => $this->cancellation_requested_at?->toIso8601String(),
            'forwarded_at' => $this->forwarded_at?->toIso8601String(),
            'ready_for_delivery_at' => $this->ready_for_delivery_at?->toIso8601String(),
            'completed_at' => $this->completed_at?->toIso8601String(),
            'cancelled_at' => $this->cancelled_at?->toIso8601String(),
            'revision_reason' => $this->revision_reason,
            'terms' => $this->terms,
            'request_delivery_date' => $this->request_delivery_date?->toDateString(),
            'requested_delivery_date' => $submission?->request_delivery_date?->toDateString(),
            'client_po_number' => $this->client_po_number,
            'notes' => $submission?->notes,
            'delivery_date' => $this->relationLoaded('delivery') ? $this->delivery?->delivery_date->toDateString() : null,
            'received_by' => $this->relationLoaded('delivery') ? $this->delivery?->received_by : null,
            'issue' => $this->issue_reported_at === null ? null : [
                'description' => $this->issue_description,
                'reported_at' => $this->issue_reported_at->toIso8601String(),
            ],
            'items' => $this->whenLoaded('items', fn () => $this->visibleLines()->map(fn ($line) => [
                'item' => new ItemResource($line->item),
                'quantity' => $this->isDispatched() ? $line->quantity_picked : $line->quantity,
                'unit_cost' => $line->unit_cost !== null ? (float) $line->unit_cost : null,
                'discount_percent' => (float) $line->discount_percent,
                'total' => $line->total !== null && ! $this->isCancelled() ? (float) $line->total : null,
            ])),
            'items_count' => $this->whenCounted('items'),
            'total' => $this->isCancelled() ? null : $this->total(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }

    private function total(): mixed
    {
        return $this->relationLoaded('items')
            ? $this->orderTotal()
            : ($this->whenAggregated('items', 'total', 'sum', fn ($sum) => (float) $sum) ?? 0.0);
    }

    private function visibleLines(): Collection
    {
        $lines = $this->items->sortBy('id');

        return ($this->isDispatched() ? $lines->where('quantity_picked', '>', 0) : $lines)->values();
    }

    private function isCancelled(): bool
    {
        return $this->order_status === 'cancelled';
    }
}
