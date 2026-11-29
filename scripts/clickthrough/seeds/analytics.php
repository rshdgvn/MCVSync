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
use App\Models\Unit;
use App\Models\User;
use App\Models\Zone;
use App\Services\AccountProvisioningService;
use App\Services\ClientOrderFormService;
use App\Services\ClientSubmissionService;
use App\Services\DeliveryService;
use App\Services\DiscountService;
use App\Services\IncomingMessageService;
use App\Support\BusinessDate;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;

$employee = fn (string $email) => User::where('email', $email)->firstOrFail()->employee;
$sales = $employee('sales@mcvsync.test');
$picker = $employee('purchasing@mcvsync.test');
$logistics = $employee('logistics@mcvsync.test');
$main = Branch::where('is_main', true)->firstOrFail();
$cebu = Branch::where('code', 'CEBU')->firstOrFail();
$demo = Client::whereHas('user', fn ($query) => $query->where('email', 'client@mcvsync.test'))->firstOrFail();
$newClient = fn (string $name, string $email, Branch $branch) => app(AccountProvisioningService::class)->createClient(
    ['name' => $name, 'email' => $email, 'password' => getenv('SEED_USER_PASSWORD')],
    ['address' => 'Click-through address', 'contact' => '0917 555 0100', 'zone_id' => Zone::value('id'), 'client_type' => 'reseller', 'branch_id' => $branch->id],
);
$bayanihan = $newClient('Bayanihan Pharmacy', 'bayanihan@mcvsync.test', $main);
$quiet = $newClient('Quiet Clinic', 'quiet@mcvsync.test', $main);
$cebuClinic = $newClient('Cebu Polyclinic', 'cebupoly@mcvsync.test', $cebu);

$category = Category::create(['name' => 'Consumables']);
$unit = Unit::create(['code' => 'box', 'name' => 'Box']);
$item = fn (string $name, string $sku, bool $expires = false) => Item::factory()->create([
    'name' => $name, 'sku' => $sku, 'category_id' => $category->id, 'unit_id' => $unit->id, 'has_expiry' => $expires, 'expiry_alert_threshold_days' => 60,
]);
$gloves = $item('Surgical Gloves Medium', 'GLV-M-100');
$gauze = $item('Sterile Gauze Pad', 'GZE-4X4');
$item('Face Shield', 'FSH-01');
$saline = $item('Saline Solution 1L', 'SAL-1L', true);
$alcohol = $item('Isopropyl Alcohol', 'ALC-500', true);
$later = $item('Povidone Iodine', 'PVI-120', true);
$expired = $item('Expired Saline', 'SAL-OLD', true);
$stock = fn (Item $stocked, Branch $branch, string $batch, ?int $days) => Batch::factory()->create([
    'item_id' => $stocked->id, 'branch_id' => $branch->id, 'batch_number' => $batch, 'quantity' => 4321,
    'expiry_date' => $days === null ? null : BusinessDate::today()->addDays($days)->toDateString(),
]);
foreach ([$main, $cebu] as $branch) {
    $stock($gloves, $branch, "GLV-{$branch->code}", null);
    $stock($gauze, $branch, "GZE-{$branch->code}", null);
}
$stock($saline, $main, 'SECRET-LOT-1', 5);
$stock($alcohol, $main, 'SECRET-LOT-2', 14);
$stock($later, $main, 'SECRET-LOT-3', 45);
$stock($expired, $main, 'SECRET-LOT-4', -3);
$stock($alcohol, $main, 'SECRET-LOT-6', -8);
$stock($saline, $cebu, 'SECRET-LOT-5', 9);

foreach ([$demo, $bayanihan, $quiet, $cebuClinic] as $client) {
    foreach ([[$gloves, 100], [$gauze, 50]] as [$priced, $srp]) {
        ClientItemPrice::create(['client_id' => $client->id, 'item_id' => $priced->id, 'srp' => $srp, 'set_by' => $sales->id]);
    }
}
app(DiscountService::class)->setDiscount($demo->id, $saline->id, 12, $sales);

$orders = app(ClientOrderFormService::class);
$now = CarbonImmutable::now(config('mcvsync.business_timezone'));
$at = function (int $daysAgo, string $time = '10:00') use ($now): void {
    $moment = $now->subDays($daysAgo)->setTimeFromTimeString($time);
    Carbon::setTestNow($moment);
    CarbonImmutable::setTestNow($moment);
};
$complete = function (ClientOrderForm $cof, int $daysAgo, ?int $picked = null) use ($orders, $at, $sales, $picker, $logistics) {
    $orders->forward($cof->fresh(), $sales);
    foreach ($cof->items()->get() as $line) {
        $orders->pick($cof->fresh(), ['item_id' => $line->item_id, 'quantity' => $picked ?? $line->quantity], $picker, null);
    }
    if ($picked !== null) {
        $orders->completePicking($cof->fresh(), null);
        $orders->approveDispatch($cof->fresh(), $sales, null);
    }
    $at(max(0, $daysAgo - 1));
    app(DeliveryService::class)->confirm($cof->fresh(), ['delivery_date' => BusinessDate::todayString(), 'received_by' => 'Clerk', 'notes' => null], $logistics, null);
    $orders->confirmReceipt($cof->fresh());

    return $cof->fresh();
};
$order = function (Client $client, int $daysAgo, Item $ordered, int $quantity, ?int $picked = null) use ($at, $complete) {
    $at($daysAgo);
    $cof = app(ClientSubmissionService::class)->submit($client, [['item_id' => $ordered->id, 'quantity' => $quantity]], null);

    return $complete($cof, $daysAgo, $picked);
};
$manual = function (Client $client, int $daysAgo, Item $ordered, int $quantity) use ($at, $orders, $sales, $complete) {
    $at($daysAgo);
    $message = app(IncomingMessageService::class)->log($client, 'email', UploadedFile::fake()->createWithContent('po.pdf', '%PDF-1.4 analytics'), now()->subHour()->toDateTimeString(), null, $sales);

    return $complete($orders->createManual(['client_id' => $client->id, 'incoming_message_id' => $message->id], [['item_id' => $ordered->id, 'quantity' => $quantity]], $sales), $daysAgo);
};

$usual = [$order($demo, 50, $gloves, 10), $order($demo, 43, $gloves, 10), $order($demo, 36, $gloves, 10)];
$large = $order($demo, 22, $gloves, 60);
$small = $order($demo, 15, $gloves, 1);
$short = $order($bayanihan, 20, $gauze, 20, 8);
$manualOrder = $manual($bayanihan, 12, $gauze, 30);
$order($quiet, 45, $gauze, 4);
$order($cebuClinic, 8, $gloves, 99);
$at(0, $now->subMinutes(5)->format('H:i'));
$pending = app(ClientSubmissionService::class)->submit($demo, [['item_id' => $gauze->id, 'quantity' => 2]], null);

foreach (compact('large', 'small', 'short', 'manualOrder', 'pending') as $label => $cof) {
    echo "{$label}: {$cof->cof_number} (#{$cof->id}) ".($cof->dr_number ?? 'no DR')."\n";
}
