<?php

require $argv[1].'/vendor/autoload.php';
$app = require $argv[1].'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use App\Models\Batch;
use App\Models\Branch;
use App\Models\Category;
use App\Models\Client;
use App\Models\ClientItemPrice;
use App\Models\ClientOrderForm;
use App\Models\Item;
use App\Models\Payment;
use App\Models\Unit;
use App\Models\User;
use App\Models\Zone;
use App\Services\AccountProvisioningService;
use App\Services\ClientOrderFormService;
use App\Services\ClientSubmissionService;
use App\Services\DeliveryService;
use App\Services\DiscountService;
use App\Services\PaymentService;
use App\Support\BusinessDate;

$employee = fn (string $email) => User::where('email', $email)->firstOrFail()->employee;
$sales = $employee('sales@mcvsync.test');
$picker = $employee('purchasing@mcvsync.test');
$logistics = $employee('logistics@mcvsync.test');
$accounting = $employee('accounting@mcvsync.test');
$main = Branch::where('is_main', true)->firstOrFail();
$demo = Client::whereHas('user', fn ($query) => $query->where('email', 'client@mcvsync.test'))->firstOrFail();
$other = app(AccountProvisioningService::class)->createClient(
    ['name' => 'Rival Clinic', 'email' => 'rival@mcvsync.test', 'password' => getenv('SEED_USER_PASSWORD')],
    ['address' => 'Malolos, Bulacan', 'contact' => '0917 555 0999', 'zone_id' => Zone::value('id'), 'client_type' => 'direct', 'branch_id' => $main->id],
);

$category = Category::create(['name' => 'Consumables']);
$unit = Unit::create(['code' => 'box', 'name' => 'Box']);
$make = function (string $name, float $srp, bool $active = true) use ($category, $unit, $main, $demo, $other, $sales) {
    $item = Item::factory()->create(['name' => $name, 'has_expiry' => false, 'category_id' => $category->id, 'unit_id' => $unit->id, 'is_active' => $active]);
    Batch::factory()->create(['item_id' => $item->id, 'branch_id' => $main->id, 'batch_number' => "SECRET-BATCH-{$item->id}", 'quantity' => 500, 'expiry_date' => null]);
    foreach ([$demo, $other] as $client) {
        ClientItemPrice::create(['client_id' => $client->id, 'item_id' => $item->id, 'srp' => $srp, 'set_by' => $sales->id]);
    }

    return $item;
};
$gloves = $make('Surgical Gloves Medium', 120);
$gauze = $make('Sterile Gauze Pad', 50);
$shield = $make('Face Shield', 45);
$retired = $make('Mercury Thermometer', 90, false);
app(DiscountService::class)->setDiscount($demo->id, $gauze->id, 10, $sales);

$orders = app(ClientOrderFormService::class);
$place = fn (Client $client, array $lines, ?string $notes = null, array $request = []) => app(ClientSubmissionService::class)->submit(
    $client, collect($lines)->map(fn (int $quantity, int $id) => ['item_id' => $id, 'quantity' => $quantity])->values()->all(), $notes, $request,
);
$forward = function (Client $client, array $lines, ?string $notes = null) use ($place, $orders, $sales) {
    $cof = $place($client, $lines, $notes);
    $orders->update($cof->fresh(), ['terms' => '30 Days', 'remarks' => 'SECRET remark by Sales', 'request_delivery_date' => BusinessDate::today()->addDays(2)->toDateString()], null);

    return $orders->forward($cof->fresh(), $sales);
};
$pick = function (ClientOrderForm $cof, array $lines) use ($orders, $picker) {
    foreach ($lines as $itemId => $quantity) {
        $orders->pick($cof->fresh(), ['item_id' => $itemId, 'quantity' => $quantity], $picker, null);
    }

    return $cof->fresh();
};
$ready = fn (array $lines, ?string $notes = null) => $pick($forward($demo, $lines, $notes), $lines);
$deliver = function (ClientOrderForm $cof, string $receiver) use ($logistics) {
    app(DeliveryService::class)->confirm($cof->fresh(), ['delivery_date' => BusinessDate::todayString(), 'received_by' => $receiver, 'notes' => 'SECRET delivery note'], $logistics, null);

    return $cof->fresh();
};
$short = function (array $lines, array $picked) use ($forward, $pick, $orders, $demo, $sales) {
    $cof = $pick($forward($demo, $lines), $picked);
    $orders->completePicking($cof->fresh(), null);
    $orders->holdDispatch($cof->fresh(), $sales, 'SECRET hold note');

    return $cof->fresh();
};

$pending = $place($demo, [$gloves->id => 10, $gauze->id => 4], 'Please deliver before noon.');
$orders->update($pending->fresh(), ['remarks' => 'SECRET pays late'], null);
$stale = $place($demo, [$gloves->id => 1]);
$revision = $place($demo, [$gloves->id => 5, $gauze->id => 2], 'For the new room.', ['request_delivery_date' => BusinessDate::today()->addDays(4)->toDateString(), 'client_po_number' => 'PO-ROOM-9']);
$orders->sendForRevision($revision->fresh(), 'Please confirm the glove quantity. You usually order 50.');
$shortHeld = $short([$gloves->id => 8, $shield->id => 6], [$gloves->id => 3]);
$processing = $forward($demo, [$gloves->id => 7]);
$readyShort = $short([$gloves->id => 10, $shield->id => 6], [$gloves->id => 4]);
$orders->approveDispatch($readyShort->fresh(), $sales, 'SECRET approval note');
$cancelRequested = $ready([$gloves->id => 2]);
$orders->requestCancellation($cancelRequested->fresh());
$toConfirm = $deliver($ready([$gloves->id => 2, $gauze->id => 10]), 'Nurse Joy Santos');
$toReport = $deliver($ready([$gloves->id => 3]), 'Mark Reyes');
$withIssue = $deliver($ready([$gloves->id => 4]), 'Ana Villegas');
$orders->reportIssue($withIssue->fresh(), 'One box arrived torn.');
$due = $deliver($ready([$gloves->id => 5]), 'Front desk');
$orders->confirmReceipt($due->fresh());
$paid = $deliver($ready([$gloves->id => 6]), 'Front desk');
$orders->confirmReceipt($paid->fresh());
app(PaymentService::class)->approve(
    Payment::where('reference_id', $paid->id)->where('reference_type', 'client_order_form')->firstOrFail(),
    ['method' => 'bank_transfer', 'date_received' => BusinessDate::todayString(), 'reference_note' => 'SECRET deposit slip'],
    $accounting,
);
$cancelled = $place($demo, [$gauze->id => 1], 'Ordered twice.');
$orders->cancel($cancelled->fresh());
$cancelledLate = $short([$gloves->id => 9, $shield->id => 2], [$gloves->id => 5]);
$orders->approveDispatch($cancelledLate->fresh(), $sales, null);
$orders->requestCancellation($cancelledLate->fresh());
$orders->confirmCancellation($cancelledLate->fresh(), $sales);
$rival = $place($other, [$gloves->id => 77], 'SECRET rival note');
$staleRequest = $forward($demo, [$gloves->id => 1]);
$page = collect(range(1, 4))->map(fn () => $place($demo, [$shield->id => 1]));

foreach (compact('pending', 'stale', 'revision', 'shortHeld', 'processing', 'readyShort', 'cancelRequested', 'toConfirm', 'toReport', 'withIssue', 'due', 'paid', 'cancelled', 'cancelledLate', 'rival', 'staleRequest') as $label => $cof) {
    echo "{$label}: {$cof->cof_number} (#{$cof->id})\n";
}
echo "retired item: #{$retired->id}\n";
