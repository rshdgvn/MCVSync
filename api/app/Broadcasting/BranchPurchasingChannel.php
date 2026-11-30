<?php

namespace App\Broadcasting;

use App\Broadcasting\Concerns\AuthorizesStaffBranch;
use App\Models\PurchaseOrder;
use App\Models\User;
use Illuminate\Support\Facades\Gate;

class BranchPurchasingChannel
{
    use AuthorizesStaffBranch;

    public function join(User $user, int $branchId): bool
    {
        return $this->isActiveStaff($user)
            && $this->coversBranch($user, $branchId)
            && Gate::forUser($user)->allows('viewAny', PurchaseOrder::class);
    }
}
