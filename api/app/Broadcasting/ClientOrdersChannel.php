<?php

namespace App\Broadcasting;

use App\Models\User;

class ClientOrdersChannel
{
    public function join(User $user, int $clientId): bool
    {
        return $user->type === 'client' && $user->is_active && $user->client?->id === $clientId;
    }
}
