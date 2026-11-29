<?php

namespace App\Broadcasting;

use App\Broadcasting\Concerns\AuthorizesStaffBranch;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Support\Facades\Gate;

class PaymentsChannel
{
    use AuthorizesStaffBranch;

    public function join(User $user): bool
    {
        return $this->isActiveStaff($user) && Gate::forUser($user)->allows('viewAny', Payment::class);
    }
}
