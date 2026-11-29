<?php

namespace App\Broadcasting\Concerns;

use App\Models\User;

trait AuthorizesStaffBranch
{
    private function isActiveStaff(User $user): bool
    {
        return $user->type === 'staff' && $user->is_active;
    }

    private function coversBranch(User $user, int $branchId): bool
    {
        return $user->hasRole(['admin', 'super_admin'], 'staff') || $user->employee?->branch_id === $branchId;
    }
}
