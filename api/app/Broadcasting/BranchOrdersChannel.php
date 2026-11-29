<?php

namespace App\Broadcasting;

use App\Broadcasting\Concerns\AuthorizesStaffBranch;
use App\Models\ClientOrderForm;
use App\Models\User;
use Illuminate\Support\Facades\Gate;

class BranchOrdersChannel
{
    use AuthorizesStaffBranch;

    private const ABILITIES = ['viewAny', 'viewLogistics', 'fulfill'];

    public function join(User $user, int $branchId): bool
    {
        return $this->isActiveStaff($user)
            && $this->coversBranch($user, $branchId)
            && Gate::forUser($user)->any(self::ABILITIES, ClientOrderForm::class);
    }
}
