<?php

require $argv[1].'/vendor/autoload.php';
$app = require $argv[1].'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use App\Models\Batch;
use App\Models\Branch;
use App\Models\Category;
use App\Models\Client;
use App\Models\ClientItemPrice;
use App\Models\Item;
use App\Models\Supplier;
use App\Models\Unit;
use App\Models\User;
use App\Models\Zone;
use App\Services\AccountProvisioningService;
use App\Services\ClientOrderFormService;
use App\Services\ClientSubmissionService;
use App\Services\EmployeeRoleAssignmentService;
use App\Services\DeliveryService;
use App\Services\PurchaseOrderService;
use App\Services\TransferService;
use App\Support\BusinessDate;

$employee = fn (string $email) => User::where('email', $email)->firstOrFail()->employee;
$sales = $employee('sales@mcvsync.test');
$picker = $employee('purchasing@mcvsync.test');
$logistics = $employee('logistics@mcvsync.test');
$main = Branch::where('is_main', true)->firstOrFail();
$cebu = Branch::where('code', 'CEBU')->firstOrFail();
$password = getenv('SEED_USER_PASSWORD');
$provisioning = app(AccountProvisioningService::class);
$cebuBuyer = $provisioning->createStaff(['name' => 'Cebu Buyer', 'email' => 'purchasing.cebu@mcvsync.test', 'password' => $password], branchId: $cebu->id, position: 'Purchasing Officer');
app(EmployeeRoleAssignmentService::class)->assign($cebuBuyer, 'purchasing');
$demo = Client::whereHas('user', fn ($query) => $query->where('email', 'client@mcvsync.test'))->firstOrFail();
$newClient = fn (string $name, string $email, Branch $branch) => $provisioning->createClient(
    ['name' => $name, 'email' => $email, 'password' => $password],
    ['address' => 'Click-through address', 'contact' => '0917 555 0100', 'zone_id' => Zone::value('id'), 'client_type' => 'direct', 'branch_id' => $branch->id],
);
$rival = $newClient('Rival Clinic', 'rival@mcvsync.test', $main);
$cebuClinic = $newClient('Cebu Polyclinic', 'cebupoly@mcvsync.test', $cebu);

$gloves = Item::factory()->create([
    'name' => 'Surgical Gloves Medium', 'sku' => 'GLV-M-100', 'has_expiry' => false, 'is_active' => true,
    'category_id' => Category::create(['name' => 'Consumables'])->id, 'unit_id' => Unit::create(['code' => 'box', 'name' => 'Box'])->id,
]);
foreach ([$main, $cebu] as $branch) {
    Batch::factory()->create(['item_id' => $gloves->id, 'branch_id' => $branch->id, 'batch_number' => "GLV-{$branch->code}", 'quantity' => 500, 'expiry_date' => null]);
}
foreach ([$demo, $rival, $cebuClinic] as $client) {
    ClientItemPrice::create(['client_id' => $client->id, 'item_id' => $gloves->id, 'srp' => 987.65, 'set_by' => $sales->id]);
}

$orders = app(ClientOrderFormService::class);
$place = fn (Client $client, int $quantity = 4) => app(ClientSubmissionService::class)->submit($client, [['item_id' => $gloves->id, 'quantity' => $quantity]], null);
$forward = fn (Client $client, int $quantity = 4) => $orders->forward($place($client, $quantity), $sales);
$ready = function (Client $client) use ($forward, $orders, $gloves, $picker) {
    $cof = $forward($client);
    $orders->pick($cof->fresh(), ['item_id' => $gloves->id, 'quantity' => 4], $picker, null);

    return $cof->fresh();
};
$deliver = function ($cof) use ($logistics) {
    app(DeliveryService::class)->confirm($cof, ['delivery_date' => BusinessDate::todayString(), 'received_by' => 'Clerk', 'notes' => null], $logistics, null);

    return $cof->fresh();
};

$toForward = $place($demo);
$toPick = $forward($demo, 10);
$toDeliver = $ready($demo);
$toConfirm = $deliver($ready($demo));
$toCancel = $ready($demo);
$onPickScreen = $forward($demo);
$cebuOrder = $place($cebuClinic);
$missed = $forward($demo);
$ownAction = $place($demo);
$transfers = app(TransferService::class);
$transfer = $transfers->create([], [['item_id' => $gloves->id, 'quantity' => 5]], $cebuBuyer, $cebu->id);
$openTransfer = $transfers->create([], [['item_id' => $gloves->id, 'quantity' => 6]], $cebuBuyer, $cebu->id);
$supplier = Supplier::create(['name' => 'Luzon Surgical Corp', 'phone' => '02 8123 4567']);
$purchaseOrder = fn (int $quantity) => app(PurchaseOrderService::class)->create(
    ['supplier_id' => $supplier->id, 'branch_id' => $main->id],
    [['item_id' => $gloves->id, 'quantity_ordered' => $quantity, 'unit_cost' => 987.65]],
    $picker,
);
$toMarkReady = $purchaseOrder(20);
$short = $purchaseOrder(30);
app(PurchaseOrderService::class)->markReady($short);

foreach (compact('toForward', 'toPick', 'toDeliver', 'toConfirm', 'toCancel', 'onPickScreen', 'cebuOrder', 'missed', 'ownAction') as $label => $cof) {
    echo "{$label}: {$cof->cof_number} (#{$cof->id})\n";
}
echo "transfers: {$transfer->transfer_number} {$openTransfer->transfer_number}; POs: {$toMarkReady->po_number} {$short->po_number}; item #{$gloves->id}\n";
