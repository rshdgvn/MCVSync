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
use App\Models\Unit;
use App\Models\User;
use App\Models\Zone;
use App\Services\AccountProvisioningService;
use App\Services\ClientOrderFormService;
use App\Services\ClientSubmissionService;
use App\Services\DeliveryService;
use App\Support\BusinessDate;
use Carbon\Carbon;
use Carbon\CarbonImmutable;

$employee = fn (string $email) => User::where('email', $email)->firstOrFail()->employee;
$sales = $employee('sales@mcvsync.test');
$picker = $employee('purchasing@mcvsync.test');
$logistics = $employee('logistics@mcvsync.test');
$main = Branch::where('is_main', true)->firstOrFail();
$cebu = Branch::where('code', 'CEBU')->firstOrFail();
$demo = Client::whereHas('user', fn ($query) => $query->where('email', 'client@mcvsync.test'))->firstOrFail();
$demo->update(['address' => 'Unit 4, 2nd Floor, Villanueva Medical Arts Building, MacArthur Highway, Barangay Dolores, City of San Fernando, Pampanga']);
$cebuClient = app(AccountProvisioningService::class)->createClient(
    ['name' => 'Cebu Polyclinic', 'email' => 'cebupoly@mcvsync.test', 'password' => getenv('SEED_USER_PASSWORD')],
    ['address' => 'Lahug, Cebu City', 'contact' => '0917 555 0321', 'zone_id' => Zone::value('id'), 'client_type' => 'direct', 'branch_id' => $cebu->id],
);

$gloves = Item::factory()->create([
    'name' => 'Surgical Gloves Medium', 'sku' => 'GLV-M-100', 'has_expiry' => false,
    'category_id' => Category::create(['name' => 'Consumables'])->id, 'unit_id' => Unit::create(['code' => 'box', 'name' => 'Box'])->id,
]);
foreach ([$main, $cebu] as $branch) {
    Batch::factory()->create(['item_id' => $gloves->id, 'branch_id' => $branch->id, 'batch_number' => "GLV-{$branch->code}", 'quantity' => 500, 'expiry_date' => null]);
}
foreach ([$demo, $cebuClient] as $client) {
    ClientItemPrice::create(['client_id' => $client->id, 'item_id' => $gloves->id, 'srp' => 120, 'set_by' => $sales->id]);
}

$orders = app(ClientOrderFormService::class);
$now = CarbonImmutable::now(config('mcvsync.business_timezone'));
$at = function (int $daysAgo) use ($now): void {
    $moment = $daysAgo === 0 ? null : $now->subDays($daysAgo)->setTime(12, 0);
    Carbon::setTestNow($moment);
    CarbonImmutable::setTestNow($moment);
};
$forward = fn (Client $client, int $quantity) => $orders->forward(
    app(ClientSubmissionService::class)->submit($client, [['item_id' => $gloves->id, 'quantity' => $quantity]], null), $sales,
);
$ready = function (Client $client, int $quantity) use ($forward, $orders, $gloves, $picker) {
    $cof = $forward($client, $quantity);
    $orders->pick($cof->fresh(), ['item_id' => $gloves->id, 'quantity' => $quantity], $picker, null);

    return $cof->fresh();
};
$deliver = fn ($cof, string $receiver) => app(DeliveryService::class)->confirm(
    $cof, ['delivery_date' => BusinessDate::todayString(), 'received_by' => $receiver], $logistics, null,
);

$at(3);
$aging = $ready($demo, 10);
$at(2);
$conflict = $ready($demo, 3);
$at(1);
$cancelling = $ready($demo, 2);
$orders->requestCancellation($cancelling);
$at(0);
$fresh = $ready($demo, 1);
$dated = $forward($demo, 4);
$dated->update(['request_delivery_date' => $now->addDays(3)->toDateString()]);
$undated = $forward($demo, 5);
$cebuOrder = $ready($cebuClient, 6);
$at(20);
$old = $ready($demo, 7);
$deliver($old, 'Old Receiver');
$at(1);
$recent = $ready($demo, 8);
$deliver($recent, 'Recent Receiver');
$at(0);
Illuminate\Support\Facades\DB::table('deliveries')->where('client_order_form_id', $recent->id)->update(['created_at' => now()]);

foreach (compact('aging', 'conflict', 'cancelling', 'fresh', 'dated', 'undated', 'cebuOrder', 'old', 'recent') as $label => $cof) {
    echo "{$label}: {$cof->cof_number} (#{$cof->id})\n";
}
