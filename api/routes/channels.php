<?php

use App\Broadcasting\BranchInventoryChannel;
use App\Broadcasting\BranchOrdersChannel;
use App\Broadcasting\BranchPurchasingChannel;
use App\Broadcasting\ClientOrdersChannel;
use App\Broadcasting\PaymentsChannel;
use Illuminate\Support\Facades\Broadcast;

$staff = ['guards' => ['staff']];
$client = ['guards' => ['client']];

Broadcast::channel('branch.{branchId}.inventory', BranchInventoryChannel::class, $staff);
Broadcast::channel('branch.{branchId}.orders', BranchOrdersChannel::class, $staff);
Broadcast::channel('branch.{branchId}.purchasing', BranchPurchasingChannel::class, $staff);
Broadcast::channel('payments', PaymentsChannel::class, $staff);
Broadcast::channel('client.{clientId}.orders', ClientOrdersChannel::class, $client);
