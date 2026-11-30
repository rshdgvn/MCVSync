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
use App\Services\DiscountService;
use App\Services\IncomingMessageService;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;

$main = Branch::where('is_main', true)->firstOrFail();
$cebu = Branch::where('code', 'CEBU')->firstOrFail();
$sales = User::where('email', 'sales@mcvsync.test')->firstOrFail()->employee;
$accounting = User::where('email', 'accounting@mcvsync.test')->firstOrFail()->employee;
$picker = User::where('email', 'purchasing@mcvsync.test')->firstOrFail()->employee;
$demoClient = Client::whereHas('user', fn ($query) => $query->where('email', 'client@mcvsync.test'))->firstOrFail();
$zone = Zone::where('name', 'Pampanga/Bulacan')->firstOrFail();

$travel = function (?CarbonImmutable $moment): void {
    Carbon::setTestNow($moment);
    CarbonImmutable::setTestNow($moment);
};
$today = CarbonImmutable::now();
$ago = fn (int $days, string $time = '10:00') => $today->subDays($days)->setTimeFromTimeString($time);

$category = Category::create(['name' => 'Consumables']);
$boxes = Unit::create(['code' => 'box', 'name' => 'Box']);
$item = fn (string $name, string $sku) => Item::factory()->create([
    'name' => $name, 'sku' => $sku, 'category_id' => $category->id, 'unit_id' => $boxes->id, 'has_expiry' => false,
]);
$gloves = $item('Surgical Gloves Medium', 'GLV-M-100');
$syringe = $item('Syringe 5ml', 'SYR-5ML');
$masks = $item('Face Mask Box', 'MSK-50');
$shield = $item('Face Shield', 'FSH-01');

foreach ([[$gloves, 'GLV-B1'], [$syringe, 'SYR-B1'], [$masks, 'MSK-B1']] as [$stocked, $batch]) {
    Batch::factory()->create(['item_id' => $stocked->id, 'branch_id' => $main->id, 'batch_number' => $batch, 'quantity' => 200, 'expiry_date' => null]);
}

$provisioning = app(AccountProvisioningService::class);
$newClient = fn (string $name, string $email, string $type, Branch $branch) => $provisioning->createClient(
    ['name' => $name, 'email' => $email, 'password' => getenv('SEED_USER_PASSWORD')],
    ['address' => 'Click-through address', 'contact' => '0917 555 0100', 'zone_id' => $zone->id, 'client_type' => $type, 'branch_id' => $branch->id],
);
$bayanihan = $newClient('Bayanihan Pharmacy', 'bayanihan@mcvsync.test', 'reseller', $main);
$quiet = $newClient('Quiet Clinic', 'quiet@mcvsync.test', 'direct', $main);
$cebuClinic = $newClient('Cebu Polyclinic', 'cebupoly@mcvsync.test', 'direct', $cebu);

foreach ([$demoClient, $bayanihan, $quiet, $cebuClinic] as $client) {
    foreach ([[$gloves, 120], [$syringe, 10], [$masks, 80]] as [$priced, $srp]) {
        ClientItemPrice::create(['client_id' => $client->id, 'item_id' => $priced->id, 'srp' => $srp, 'set_by' => $accounting->id]);
    }
}
$discounts = app(DiscountService::class);
$discounts->setDiscount($demoClient->id, $gloves->id, 5, $sales);
$discounts->setDiscount($cebuClinic->id, $syringe->id, 8, $sales);

$submissions = app(ClientSubmissionService::class);
$orders = app(ClientOrderFormService::class);
$submit = fn (Client $client, array $lines, ?string $notes = null) => $submissions->submit(
    $client,
    array_map(fn ($line) => ['item_id' => $line[0]->id, 'quantity' => $line[1]], $lines),
    $notes,
);
$forwarded = function (Client $client, array $lines) use ($submit, $orders, $sales) {
    return $orders->forward($submit($client, $lines), $sales);
};
$pick = fn (ClientOrderForm $cof, Item $picked, int $quantity) => $orders->pick($cof->fresh(), ['item_id' => $picked->id, 'quantity' => $quantity], $picker, null);

$travel($ago(3));
$waiting = $forwarded($demoClient, [[$gloves, 10], [$syringe, 5]]);
$travel($ago(2));
$pick($waiting, $gloves, 6);
$pick($waiting, $syringe, 5);
$orders->completePicking($waiting->fresh(), null);

$held = $forwarded($bayanihan, [[$masks, 8]]);
$pick($held, $masks, 3);
$orders->completePicking($held->fresh(), null);
$orders->holdDispatch($held->fresh(), $sales, 'Asking Bayanihan if 3 boxes are enough for now.');

$travel($ago(5));
$approved = $forwarded($demoClient, [[$gloves, 4]]);
$pick($approved, $gloves, 2);
$orders->completePicking($approved->fresh(), null);
$orders->approveDispatch($approved->fresh(), $sales, 'Client agreed to 2 boxes.');

$travel(null);
$clean = $forwarded($bayanihan, [[$syringe, 2]]);
$pick($clean, $syringe, 2);

$travel($ago(1));
$cancelReady = $forwarded($demoClient, [[$gloves, 3]]);
$pick($cancelReady, $gloves, 3);
$orders->requestCancellation($cancelReady->fresh());
$cancelPartial = $forwarded($bayanihan, [[$syringe, 5]]);
$pick($cancelPartial, $syringe, 2);
$orders->requestCancellation($cancelPartial->fresh());

$awaiting = $submit($demoClient, [[$gloves, 2], [$shield, 4]], 'Adding face shields this time.');
$travel($ago(4));
$revision = $submit($bayanihan, [[$masks, 30]]);
$orders->sendForRevision($revision, 'Please confirm 30 boxes; your usual order is 10.');

$travel($ago(45));
$submit($quiet, [[$syringe, 10]]);

$travel($ago(20));
$delivered = $forwarded($demoClient, [[$syringe, 7]]);
$pick($delivered, $syringe, 7);
$orders->markDelivered($delivered->fresh());

$travel(null);
$cancelReady->fresh()->touch();
$submit($cebuClinic, [[$syringe, 3]], 'Cebu order that Apalit Sales should never see.');

$message = app(IncomingMessageService::class)->log(
    $bayanihan,
    'email',
    UploadedFile::fake()->create('bayanihan-po.pdf', 24, 'application/pdf'),
    CarbonImmutable::now()->subDays(2)->toDateTimeString(),
    'Emailed purchase order.',
    $sales,
);

foreach (['waiting' => $waiting, 'held' => $held, 'approved' => $approved, 'clean' => $clean, 'cancel ready' => $cancelReady, 'cancel partial' => $cancelPartial, 'awaiting pricing' => $awaiting, 'revision' => $revision] as $label => $cof) {
    echo "{$label}: {$cof->cof_number} (#{$cof->id})\n";
}
echo "stale message: {$message->id}\n";
