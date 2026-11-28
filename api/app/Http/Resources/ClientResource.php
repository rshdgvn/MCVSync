<?php

namespace App\Http\Resources;

use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ClientResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->user->name,
            'email' => $this->user->email,
            'contact' => $this->contact,
            'address' => $this->address,
            'client_type' => $this->client_type,
            'zone' => $this->zone ? new ZoneResource($this->zone) : null,
            'branch' => new BranchResource($this->whenLoaded('branch')),
            'orders_count' => $this->whenCounted('orders'),
            'last_order_at' => $this->whenHas('last_order_at', fn ($value) => $value === null ? null : CarbonImmutable::parse($value)->toIso8601String()),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
