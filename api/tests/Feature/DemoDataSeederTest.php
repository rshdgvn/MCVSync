<?php

use App\Models\Batch;
use App\Models\Branch;
use App\Models\Client;
use App\Models\ClientOrderForm;
use App\Models\Discrepancy;
use App\Models\IncomingClientMessage;
use App\Models\Item;
use App\Models\Payment;
use App\Models\PurchaseOrder;
use App\Models\StockTransaction;
use App\Models\TransferRequest;
use App\Models\User;
use App\Services\LogisticsQueueService;
use App\Support\BusinessDate;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\DemoDataSeeder;
use Illuminate\Support\Facades\Storage;

function seedDemo($test): void
{
    $test->seed(DatabaseSeeder::class);
    $test->seed(DemoDataSeeder::class);
}

beforeEach(function () {
    Storage::fake('local');
    config(['services.seed_user_password' => 'staging-password', 'services.demo_data' => true]);
});

test('the demo seeder walks every order, stock and payment state through the services', function () {
    seedDemo($this);

    expect(ClientOrderForm::query()->distinct()->orderBy('order_status')->pluck('order_status')->all())->toBe([
        'cancelled', 'completed', 'delivered', 'needs_revision', 'pending_approval', 'processing', 'ready_for_delivery',
    ]);
    expect(ClientOrderForm::query()->where('cancellation_requested', true)->count())->toBe(3);
    expect(ClientOrderForm::query()->where('cancellation_requested', true)->whereNull('cancellation_requested_at')->exists())->toBeFalse();
    expect(ClientOrderForm::query()->where('order_status', 'processing')->count())->toBe(4);
    expect(ClientOrderForm::query()->whereNotNull('dispatch_held_at')->where('order_status', 'processing')->count())->toBe(1);
    expect(ClientOrderForm::query()->whereNotNull('checked_by')->where('order_status', 'ready_for_delivery')->count())->toBe(1);
    expect(ClientOrderForm::query()->whereNotNull('issue_reported_at')->count())->toBe(2);
    expect(Discrepancy::query()->where('reference_type', 'client_order_form')->where('resolved', false)->count())->toBe(2);
    expect(TransferRequest::query()->distinct()->orderBy('status')->pluck('status')->all())->toBe([
        'awaiting_approval', 'cancelled', 'closed', 'declined', 'pending', 'shipped',
    ]);
    expect(PurchaseOrder::query()->distinct()->orderBy('status')->pluck('status')->all())->toBe([
        'cancelled', 'closed', 'draft', 'open', 'ready_for_delivery',
    ]);
    expect(Discrepancy::query()->where('reference_type', 'purchase_order')->exists())->toBeTrue();
    expect(Payment::query()->where('status', 'paid')->count())->toBeGreaterThan(3);
    expect(Payment::query()->where('status', 'payment_due')->where('expected_payment_date', '<', BusinessDate::todayString())->exists())->toBeTrue();
    expect(IncomingClientMessage::query()->where('status', 'received')->count())->toBe(4);
    expect(IncomingClientMessage::query()->where('status', 'converted')->count())->toBe(7);
    expect(Batch::query()->where('quantity', '>', 0)->where('expiry_date', '<=', BusinessDate::today()->addDays(30)->toDateString())->exists())->toBeTrue();
    expect(User::query()->where('email', 'sales.cebu@mcvsync.test')->firstOrFail()->hasRole('sales'))->toBeTrue();
});

test('the demo seeder gives Logistics fresh and aging orders and a delivery history', function () {
    seedDemo($this);
    $queue = app(LogisticsQueueService::class);
    $branches = Branch::query()->pluck('id', 'code');
    $ready = $queue->readyToDeliver()->get();
    $days = $ready->where('branch_id', $branches['APALIT'])->map(fn ($cof) => $queue->daysInQueue($cof));

    expect($days->filter(fn (int $waiting) => $queue->isAging($waiting))->count())->toBeGreaterThanOrEqual(3);
    expect($days->reject(fn (int $waiting) => $queue->isAging($waiting))->count())->toBeGreaterThanOrEqual(2);
    expect($ready->where('branch_id', $branches['CEBU']))->not->toBeEmpty();
    expect($ready->where('branch_id', $branches['DAVAO']))->not->toBeEmpty();
    expect($ready->where('cancellation_requested', true))->not->toBeEmpty();
    expect($queue->deliveryHistory(null, null)->whereNotNull('notes')->count())->toBeGreaterThanOrEqual(2);
    expect($queue->summary()['delivered_today'])->toBeGreaterThanOrEqual(1);
    expect($queue->deliveryHistory(null, null)->count())->toBeGreaterThan(15);
    expect($queue->deliveryHistory(BusinessDate::today()->subDays(7)->toDateString(), null)->get()->pluck('clientOrderForm.order_status')->unique()->values()->all())->toContain('delivered');
});

test('the demo data fills the analytics charts and lists', function () {
    seedDemo($this);
    $sales = User::query()->where('email', 'sales@mcvsync.test')->firstOrFail();
    $get = fn (string $path) => $this->actingAs($sales, 'staff')->getJson("/api/staff/{$path}")->assertOk();

    $overview = $get('sales/analytics?period=last_90');
    expect($overview->json('weekly'))->toHaveCount(8);
    expect(min(array_column(array_slice($overview->json('weekly'), 0, 7), 'order_count')))->toBeGreaterThan(0);
    expect(min(array_column(array_slice($overview->json('weekly'), 0, 7), 'order_value')))->toBeGreaterThan(0);
    expect($overview->json('top_clients'))->toHaveCount(5);
    expect($overview->json('top_items'))->toHaveCount(5);
    expect(array_column($overview->json('quiet_clients'), 'name'))->toContain('Northgate Dental Clinic');
    expect($overview->json('sources.portal'))->toBeGreaterThan($overview->json('sources.manual'));
    expect($overview->json('sources.manual'))->toBeGreaterThan(0);

    foreach (['last_30', 'last_90'] as $period) {
        foreach ($get("sales/analytics?period={$period}")->json('summary') as $figure => $values) {
            expect($values['current'])->toBeGreaterThan(0, "{$period} {$figure}");
            expect($values['previous'])->toBeGreaterThan(0, "{$period} {$figure} before");
        }
    }

    $raphael = User::query()->where('email', 'raphael@mcvsync.test')->firstOrFail();
    $sizes = array_column($get('clients/'.Client::query()->where('user_id', $raphael->id)->value('id').'/insights')->json('order_pattern.orders'), 'size');
    expect($sizes)->toContain('large', 'small', 'usual');
    expect(array_column($get('sales/expiry-alerts?suggested=1')->json('data'), 'suggested_discount_percent'))->toContain(30, 20, 10);
    expect($get('sales/analytics/items?sort=slow&period=last_30')->json('data.0.quantity'))->toBe(0);
    expect($get('client-order-forms?has_delivery_receipt=1')->json('meta.total'))->toBeGreaterThan(30);
});

test('the demo client has an order in every status the portal shows', function () {
    seedDemo($this);
    $client = User::query()->where('email', 'client@mcvsync.test')->firstOrFail();

    $response = $this->actingAs($client, 'client')->getJson('/api/portal/orders?per_page=100')->assertOk();
    $orders = collect($response->json('data'));

    foreach (ClientOrderForm::STATUSES as $status) {
        expect($response->json("counts.{$status}"))->toBeGreaterThan(0, $status);
    }
    expect($orders->where('order_status', 'pending_approval')->whereNotNull('client_po_number')->whereNotNull('request_delivery_date'))->not->toBeEmpty();
    expect($orders->where('cancellation_requested', true))->not->toBeEmpty();
    expect($orders->where('order_status', 'delivered')->whereNotNull('issue'))->not->toBeEmpty();
    expect($orders->where('order_status', 'delivered')->whereNull('issue'))->not->toBeEmpty();
    expect($orders->where('payment_status', 'paid'))->not->toBeEmpty();
    expect($orders->where('payment_status', 'payment_due'))->not->toBeEmpty();
    expect($orders->where('order_status', 'needs_revision')->whereNotNull('revision_reason'))->not->toBeEmpty();
});

test('every demo order carries the date of its outcome, at the time it happened', function () {
    seedDemo($this);

    foreach (['completed' => 'completed_at', 'cancelled' => 'cancelled_at'] as $status => $column) {
        expect(ClientOrderForm::query()->where('order_status', $status)->whereNull($column)->exists())->toBeFalse();
        expect(ClientOrderForm::query()->where('order_status', '!=', $status)->whereNotNull($column)->exists())->toBeFalse();
        expect(ClientOrderForm::query()->where($column, '<', now()->subDays(7))->exists())->toBeTrue();
        expect(ClientOrderForm::query()->whereColumn($column, '<', 'created_at')->exists())->toBeFalse();
    }
});

test('every seeded batch quantity matches its stock transactions', function () {
    seedDemo($this);

    $ledger = StockTransaction::query()->selectRaw('batch_id, sum(quantity) as total')->groupBy('batch_id')->pluck('total', 'batch_id');

    Batch::query()->get()->each(fn (Batch $batch) => expect((int) $ledger[$batch->id])->toBe((int) $batch->quantity));
});

test('the demo seeder runs once and only when switched on', function () {
    config(['services.demo_data' => false]);
    $this->seed(DatabaseSeeder::class);
    expect(Item::query()->count())->toBe(0);

    config(['services.demo_data' => true]);
    $this->seed(DemoDataSeeder::class);
    $items = Item::query()->count();
    $this->seed(DemoDataSeeder::class);

    expect($items)->toBeGreaterThan(30);
    expect(Item::query()->count())->toBe($items);
    expect(ClientOrderForm::query()->count())->toBe(ClientOrderForm::query()->distinct()->count('cof_number'));
});

test('the demo reset refuses to wipe the database unless DEMO_DATA is on', function () {
    config(['services.demo_data' => false]);
    $this->seed(DatabaseSeeder::class);
    $users = User::query()->count();

    $this->artisan('app:reset-demo')
        ->expectsOutputToContain('Refusing to reset: DEMO_DATA is not true.')
        ->assertFailed();

    expect(User::query()->count())->toBe($users);
});
