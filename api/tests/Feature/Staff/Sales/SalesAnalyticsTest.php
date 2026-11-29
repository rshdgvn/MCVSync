<?php

use App\Models\ClientOrderForm;
use App\Models\Delivery;
use App\Models\Discrepancy;
use App\Models\Item;
use App\Models\User;
use App\Services\SalesAnalyticsService;
use App\Support\BusinessDate;
use App\Support\BusinessPeriod;
use App\Support\ExpiryDiscount;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

const ANALYTICS = '/api/staff/sales/analytics';

beforeEach(function () {
    $this->travelTo(CarbonImmutable::parse('2026-11-18 10:00', 'Asia/Manila'));
    $this->sales = makeSalesUser();
    $this->client = makeClientUser(['name' => 'Alpha Clinic']);
    $this->item = Item::factory()->create(['name' => 'Gauze', 'sku' => 'GZE']);
    $this->get = fn (string $path = ANALYTICS) => $this->actingAs($this->sales, 'staff')->getJson($path)->assertOk();
});

function analyticsOrder($test, string $manilaTime, float $value = 100, array $overrides = [], ?User $client = null, ?Item $item = null): ClientOrderForm
{
    $cof = portalOrder($test, $client ?? $test->client, [($item ?? $test->item)->id => $overrides['quantity'] ?? 10]);
    $at = CarbonImmutable::parse($manilaTime, 'Asia/Manila')->utc();
    DB::table('client_order_forms')->where('id', $cof->id)->update([
        'created_at' => $at,
        'forwarded_at' => $at,
        'order_status' => 'completed',
        ...array_diff_key($overrides, ['quantity' => 0]),
    ]);
    DB::table('client_order_form_items')->where('client_order_form_id', $cof->id)->update(['unit_cost' => 10, 'total' => $value]);

    return $cof;
}

test('each period is compared with the same stretch before it', function (string $today, string $key, array $expected) {
    $this->travelTo(CarbonImmutable::parse("{$today} 12:00", 'Asia/Manila'));

    expect(array_values(BusinessPeriod::named($key)->describe()))->toBe([$key, ...$expected]);
})->with([
    'this month' => ['2026-11-18', 'this_month', ['2026-11-01', '2026-11-18', '2026-10-01', '2026-10-18']],
    'a month longer than the one before' => ['2026-03-31', 'this_month', ['2026-03-01', '2026-03-31', '2026-02-01', '2026-02-28']],
    'the first of the month' => ['2026-12-01', 'this_month', ['2026-12-01', '2026-12-01', '2026-11-01', '2026-11-01']],
    '30 days' => ['2026-11-18', 'last_30', ['2026-10-20', '2026-11-18', '2026-09-20', '2026-10-19']],
    '90 days' => ['2026-11-18', 'last_90', ['2026-08-21', '2026-11-18', '2026-05-23', '2026-08-20']],
]);

test('the overview compares orders and value with the prior period', function () {
    analyticsOrder($this, '2026-11-03 09:00', 300);
    analyticsOrder($this, '2026-11-10 09:00', 200);
    analyticsOrder($this, '2026-11-11 09:00', 999, ['order_status' => 'cancelled']);
    analyticsOrder($this, '2026-11-12 09:00', 999, ['order_status' => 'pending_approval']);
    analyticsOrder($this, '2026-10-05 09:00', 400);
    analyticsOrder($this, '2026-10-25 09:00', 5000);

    ($this->get)()
        ->assertJsonPath('period.key', 'this_month')
        ->assertJsonPath('summary.orders', ['current' => 3, 'previous' => 1])
        ->assertJsonPath('summary.order_value', ['current' => 500, 'previous' => 400]);
    ($this->get)(ANALYTICS.'?period=last_30')->assertJsonPath('summary.order_value', ['current' => 5500, 'previous' => 400]);
});

test('figures follow the Manila day, not UTC', function () {
    analyticsOrder($this, '2026-11-01 07:00', 100);
    analyticsOrder($this, '2026-10-31 23:30', 40);

    $response = ($this->get)();

    $months = collect($response->json('monthly'))->keyBy('month');
    expect($months['2026-11'])->toBe(['month' => '2026-11', 'order_count' => 1, 'order_value' => 100]);
    expect($months['2026-10']['order_value'])->toBe(40);
    $response->assertJsonPath('summary.orders.current', 1);
});

test('the weekly chart has eight Monday weeks and places orders at their edges', function () {
    analyticsOrder($this, '2026-11-16 00:00', 10);
    analyticsOrder($this, '2026-11-15 23:59', 20);
    analyticsOrder($this, '2026-09-28 00:00', 30);
    analyticsOrder($this, '2026-09-27 23:59', 999);

    $weekly = ($this->get)()->json('weekly');

    expect(array_column($weekly, 'week_start'))->toBe(['2026-09-28', '2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16']);
    expect(array_column($weekly, 'order_value'))->toBe([30, 0, 0, 0, 0, 0, 20, 10]);
    expect(array_column($weekly, 'order_count'))->toBe([1, 0, 0, 0, 0, 0, 1, 1]);
});

test('orders with several lines are counted once', function () {
    $second = Item::factory()->create();
    $cof = analyticsOrder($this, '2026-11-10 09:00', 100);
    $cof->items()->create(['item_id' => $second->id, 'quantity' => 1, 'unit_cost' => 50, 'total' => 50]);

    $response = ($this->get)();

    expect(collect($response->json('weekly'))->sum('order_count'))->toBe(1);
    $response->assertJsonPath('summary.order_value.current', 150)->assertJsonPath('top_clients.0.order_count', 1);
});

test('fulfillment time runs from forwarding to the confirmed delivery', function () {
    foreach ([['2026-11-02 08:00', '2026-11-03 08:00'], ['2026-11-04 08:00', '2026-11-04 20:00'], ['2026-10-06 08:00', '2026-10-08 08:00']] as [$forwarded, $delivered]) {
        $cof = analyticsOrder($this, $forwarded);
        $delivery = Delivery::create(['client_order_form_id' => $cof->id, 'delivery_date' => substr($delivered, 0, 10), 'received_by' => 'Clerk', 'confirmed_by' => $this->sales->employee->id]);
        DB::table('deliveries')->where('id', $delivery->id)->update(['created_at' => CarbonImmutable::parse($delivered, 'Asia/Manila')->utc()]);
    }

    ($this->get)()->assertJsonPath('summary.average_fulfillment_hours', ['current' => 18, 'previous' => 48]);
});

test('the discrepancy rate counts picked orders once, whatever the number of discrepancies', function () {
    foreach (range(1, 4) as $index) {
        $cof = analyticsOrder($this, "2026-11-0{$index} 09:00", 100, ['picking_completed_at' => CarbonImmutable::parse("2026-11-0{$index} 12:00", 'Asia/Manila')->utc()]);
        if ($index === 1) {
            foreach ([true, false] as $resolved) {
                Discrepancy::create(['reference_type' => 'client_order_form', 'reference_id' => $cof->id, 'item_id' => $this->item->id, 'type' => 'short', 'resolved' => $resolved]);
            }
        }
    }
    Discrepancy::create(['reference_type' => 'purchase_order', 'reference_id' => $cof->id, 'item_id' => $this->item->id, 'type' => 'short']);

    ($this->get)()->assertJsonPath('summary.discrepancy_rate', ['current' => 25, 'previous' => null]);
});

test('an empty history gives zeros and no rates, not errors', function () {
    ($this->get)()
        ->assertJsonPath('summary.orders', ['current' => 0, 'previous' => 0])
        ->assertJsonPath('summary.average_fulfillment_hours', ['current' => null, 'previous' => null])
        ->assertJsonPath('summary.discrepancy_rate', ['current' => null, 'previous' => null])
        ->assertJsonPath('sources', ['portal' => 0, 'manual' => 0])
        ->assertJsonPath('top_clients', [])
        ->assertJsonPath('quiet_clients', []);
    ($this->get)(ANALYTICS.'/clients')->assertJsonPath('data.0.order_count', 0)->assertJsonPath('data.0.average_order_interval_days', null);
    ($this->get)(ANALYTICS.'/items')->assertJsonPath('data.0.quantity', 0)->assertJsonPath('data.0.last_ordered_at', null);
});

test('portal and manual orders of the period are split', function () {
    analyticsOrder($this, '2026-11-02 09:00');
    analyticsOrder($this, '2026-11-03 09:00');
    analyticsOrder($this, '2026-11-04 09:00', 100, ['source_type' => 'manual']);
    analyticsOrder($this, '2026-10-04 09:00', 100, ['source_type' => 'manual', 'source_id' => 9001]);

    ($this->get)()->assertJsonPath('sources', ['portal' => 2, 'manual' => 1]);
});

test('top clients and items cover the chosen period', function () {
    $beta = makeClientUser(['name' => 'Beta Clinic']);
    analyticsOrder($this, '2026-11-05 09:00', 100);
    analyticsOrder($this, '2026-10-25 09:00', 900, [], $beta);

    ($this->get)()->assertJsonCount(1, 'top_clients')->assertJsonPath('top_clients.0.name', 'Alpha Clinic')->assertJsonPath('top_items.0.total_quantity', 10);
    ($this->get)(ANALYTICS.'?period=last_30')->assertJsonPath('top_clients.0.name', 'Beta Clinic')->assertJsonPath('top_items.0.total_quantity', 20);
});

test('a client goes quiet on the thirtieth Manila day without an order', function () {
    analyticsOrder($this, '2026-10-19 23:59', 100);
    analyticsOrder($this, '2026-10-20 00:00', 100, [], makeClientUser(['name' => 'Beta Clinic']));

    ($this->get)()->assertJsonCount(1, 'quiet_clients')->assertJsonPath('quiet_clients.0.name', 'Alpha Clinic');
    $this->travelTo(CarbonImmutable::parse('2026-11-19 00:00', 'Asia/Manila'));
    ($this->get)()->assertJsonCount(2, 'quiet_clients')
        ->assertJsonPath('quiet_clients.0.days_since_last_order', 31)
        ->assertJsonPath('quiet_clients.1.days_since_last_order', 30)
        ->assertJsonPath('quiet_clients.1.last_order_at', '2026-10-19T16:00:00+00:00');
});

test('client insights match the client profile', function () {
    foreach (['2026-09-01 09:00', '2026-09-20 15:00', '2026-10-12 08:00'] as $at) {
        analyticsOrder($this, $at, 250);
    }
    analyticsOrder($this, '2026-11-01 08:00', 999, ['order_status' => 'cancelled']);
    analyticsOrder($this, '2026-11-02 08:00', 999, ['order_status' => 'processing']);

    $row = ($this->get)(ANALYTICS.'/clients')->json('data.0');
    $profile = ($this->get)('/api/staff/clients/'.clientOf($this->client)->id.'/insights')->json();

    foreach (['order_count', 'lifetime_value', 'average_order_interval_days', 'days_since_last_order', 'overdue_ratio', 'last_order_at'] as $figure) {
        expect($row[$figure])->toEqual($profile[$figure], $figure);
    }
    expect($row['lifetime_value'])->toBe(750);
    expect($row['zone'])->toBe('Pampanga/Bulacan');
});

test('client insights sort by value, orders or how overdue, and search by name', function () {
    $beta = makeClientUser(['name' => 'Beta Clinic']);
    $gamma = makeClientUser(['name' => 'Gamma Clinic']);
    analyticsOrder($this, '2026-11-01 09:00', 900);
    foreach (['2026-11-10 09:00', '2026-11-14 09:00', '2026-11-17 09:00'] as $at) {
        analyticsOrder($this, $at, 100, [], $beta);
    }
    foreach (['2026-09-01 09:00', '2026-09-03 09:00'] as $at) {
        analyticsOrder($this, $at, 50, [], $gamma);
    }
    $names = fn (string $query) => array_column(($this->get)(ANALYTICS."/clients?{$query}")->json('data'), 'name');

    expect($names('sort=value'))->toBe(['Alpha Clinic', 'Beta Clinic', 'Gamma Clinic']);
    expect($names('sort=orders'))->toBe(['Beta Clinic', 'Gamma Clinic', 'Alpha Clinic']);
    expect($names('sort=overdue'))->toBe(['Gamma Clinic', 'Beta Clinic', 'Alpha Clinic']);
    expect($names('search=gamma'))->toBe(['Gamma Clinic']);
    ($this->get)(ANALYTICS.'/clients?per_page=2&page=2')->assertJsonCount(1, 'data')->assertJsonPath('meta.total', 3);
});

test('item performance ranks best and slow sellers, including items never sold', function () {
    $masks = Item::factory()->create(['name' => 'Masks']);
    Item::factory()->create(['name' => 'Never Sold']);
    Item::factory()->create(['name' => 'Retired', 'is_active' => false]);
    analyticsOrder($this, '2026-11-05 09:00', 100, ['quantity' => 40]);
    analyticsOrder($this, '2026-10-05 09:00', 80, ['quantity' => 25]);
    analyticsOrder($this, '2026-08-01 09:00', 80, ['quantity' => 500], null, $masks);
    analyticsOrder($this, '2026-11-06 09:00', 999, ['quantity' => 900, 'order_status' => 'cancelled'], null, $masks);

    $best = ($this->get)(ANALYTICS.'/items')->json('data');
    expect(array_column($best, 'name'))->toBe(['Gauze', 'Masks', 'Never Sold']);
    expect($best[0])->toMatchArray(['quantity' => 40, 'previous_quantity' => 25, 'order_count' => 1, 'order_value' => 100, 'last_ordered_at' => '2026-11-05T01:00:00+00:00']);

    $slow = ($this->get)(ANALYTICS.'/items?sort=slow')->json('data');
    expect(array_column($slow, 'name'))->toBe(['Never Sold', 'Masks', 'Gauze']);
    expect(array_column(($this->get)(ANALYTICS.'/items?search=gze')->json('data'), 'name'))->toBe(['Gauze']);
    expect(array_keys($best[0]))->toBe(['item_id', 'name', 'sku', 'category', 'quantity', 'previous_quantity', 'order_count', 'order_value', 'last_ordered_at']);
});

test('the order pattern flags unusually large and small orders once there is enough history', function () {
    analyticsOrder($this, '2026-11-01 09:00', 100);
    analyticsOrder($this, '2026-11-02 09:00', 900);
    analyticsOrder($this, '2026-11-03 09:00', 100);
    $pattern = fn () => ($this->get)('/api/staff/clients/'.clientOf($this->client)->id.'/insights')->json('order_pattern');
    expect(array_unique(array_column($pattern()['orders'], 'size')))->toBe(['usual']);

    analyticsOrder($this, '2026-11-04 09:00', 300);
    analyticsOrder($this, '2026-11-05 09:00', 999, ['order_status' => 'pending_approval']);

    $result = $pattern();
    expect($result['average_value'])->toBe(350);
    expect(array_column($result['orders'], 'size'))->toBe(['small', 'large', 'small', 'usual']);
    expect(array_column($result['orders'], 'order_value'))->toBe([100, 900, 100, 300]);
    expect($result['orders'][0]['ordered_at'])->toBe('2026-11-01T01:00:00+00:00');
});

test('the order pattern keeps the twenty most recent orders, oldest first', function () {
    foreach (range(1, 22) as $day) {
        analyticsOrder($this, sprintf('2026-10-%02d 09:00', $day), $day);
    }

    $orders = ($this->get)('/api/staff/clients/'.clientOf($this->client)->id.'/insights')->json('order_pattern.orders');

    expect(array_column($orders, 'order_value'))->toBe(range(3, 22));
});

test('every analytics figure stays inside the branch', function () {
    $cebu = makeClientUser(['name' => 'Cebu Clinic'], 'Pampanga/Bulacan', 'CEBU');
    analyticsOrder($this, '2026-11-05 09:00', 777, ['picking_completed_at' => '2026-11-05 10:00:00'], $cebu);

    ($this->get)()
        ->assertJsonPath('summary.orders.current', 0)
        ->assertJsonPath('summary.order_value.current', 0)
        ->assertJsonPath('summary.discrepancy_rate.current', null)
        ->assertJsonPath('sources.portal', 0)
        ->assertJsonPath('top_clients', [])
        ->assertJsonPath('top_items', []);
    expect(array_column(($this->get)(ANALYTICS.'/clients')->json('data'), 'name'))->toBe(['Alpha Clinic']);
    ($this->get)(ANALYTICS.'/items')->assertJsonPath('data.0.quantity', 0)->assertJsonPath('data.0.last_ordered_at', null);

    app()->forgetInstance('currentBranchId');
    $superAdmin = assignStaffRole(makeStaffUser([], 'APALIT'), 'super_admin');
    $this->actingAs($superAdmin, 'staff')->getJson(ANALYTICS)->assertOk()->assertJsonPath('summary.order_value.current', 777);
});

test('analytics needs the right permission and valid filters', function (string $path) {
    $this->actingAs($this->client, 'client')->getJson($path)->assertUnauthorized();
    $this->actingAs(makePurchasingUser('APALIT'), 'staff')->getJson($path)->assertForbidden();
})->with([ANALYTICS, ANALYTICS.'/clients', ANALYTICS.'/items']);

test('unknown periods and sorts are refused', function () {
    $this->actingAs($this->sales, 'staff')->getJson(ANALYTICS.'?period=forever')->assertUnprocessable()->assertJsonValidationErrors(['period']);
    $this->actingAs($this->sales, 'staff')->getJson(ANALYTICS.'/items?sort=price')->assertUnprocessable();
    $this->actingAs($this->sales, 'staff')->getJson(ANALYTICS.'/clients?sort=name')->assertUnprocessable();
});

test('the number of overview queries does not grow with the orders', function () {
    $count = function () {
        DB::flushQueryLog();
        DB::enableQueryLog();
        app(SalesAnalyticsService::class)->overview(BusinessPeriod::named('last_90'));

        return count(DB::getQueryLog());
    };
    analyticsOrder($this, '2026-11-05 09:00');
    $few = $count();
    foreach (range(1, 8) as $day) {
        analyticsOrder($this, "2026-11-0{$day} 09:00", 100, [], makeClientUser());
    }

    expect($count())->toBe($few);
});

test('the suggested discount follows the configured tiers', function (int $days, ?int $percent) {
    expect(ExpiryDiscount::suggestedPercent($days))->toBe($percent);
})->with([[-1, null], [0, 30], [7, 30], [8, 20], [15, 20], [16, 10], [30, 10], [31, null]]);

test('suggested near-expiry items are sellable, dated ahead and never reveal stock', function () {
    $stock = function (array $item, int $days, int $quantity = 5) {
        $created = Item::factory()->create(['expiry_alert_threshold_days' => 90, ...$item]);
        stockAt($this->sales, $created, $quantity, BusinessDate::today()->addDays($days)->toDateString(), fake()->unique()->bothify('B-#####'));

        return $created;
    };
    $urgent = $stock(['name' => 'Urgent'], 5);
    stockAt($this->sales, $urgent, 3, BusinessDate::today()->subDays(2)->toDateString(), 'EXPIRED-LOT');
    $stock(['name' => 'Soon'], 14);
    $stock(['name' => 'Last Day'], 30);
    $stock(['name' => 'Later'], 31);
    $stock(['name' => 'Gone'], -1);
    $stock(['name' => 'Retired', 'is_active' => false], 5);
    $stock(['name' => 'Sold Out'], 5, 0);

    $response = ($this->get)('/api/staff/sales/expiry-alerts?suggested=1');

    expect(array_map(fn (array $row) => [$row['item']['name'], $row['days_remaining'], $row['suggested_discount_percent']], $response->json('data')))
        ->toBe([['Urgent', 5, 30], ['Soon', 14, 20], ['Last Day', 30, 10]]);
    expect(array_keys($response->json('data.0')))->toBe(['item', 'branch', 'days_remaining', 'suggested_discount_percent']);
    expect($response->getContent())->not->toContain('EXPIRED-LOT');

    config(['mcvsync.expiry_discount_tiers' => [10 => 50]]);
    ($this->get)('/api/staff/sales/expiry-alerts?suggested=1')->assertJsonCount(1, 'data')->assertJsonPath('data.0.suggested_discount_percent', 50);
});

test('the near-expiry list shows expired stock without a suggestion and keeps the sellable stock of the same item', function () {
    $saline = Item::factory()->create(['name' => 'Saline', 'expiry_alert_threshold_days' => 60]);
    foreach ([-20, -2, 5, 12] as $days) {
        stockAt($this->sales, $saline, 5, BusinessDate::today()->addDays($days)->toDateString(), "LOT{$days}");
    }
    stockAt($this->sales, Item::factory()->create(['name' => 'Today', 'expiry_alert_threshold_days' => 60]), 5, BusinessDate::todayString(), 'LOT-TODAY');

    $rows = ($this->get)('/api/staff/sales/expiry-alerts')->assertJsonPath('meta.total', 3)->json('data');

    expect(array_map(fn (array $row) => [$row['item']['name'], $row['days_remaining'], $row['suggested_discount_percent']], $rows))
        ->toBe([['Saline', -20, null], ['Today', 0, 30], ['Saline', 5, 30]]);
});

test('most frequently ordered counts only the caller\'s branch, except for Admin and Super Admin', function () {
    $masks = Item::factory()->create(['name' => 'Masks']);
    analyticsOrder($this, '2026-11-01 09:00');
    foreach (['2026-11-02 09:00', '2026-11-03 09:00'] as $at) {
        analyticsOrder($this, $at, 100, ['branch_id' => testBranch('CEBU')->id], null, $masks);
    }
    $path = '/api/staff/clients/'.clientOf($this->client)->id.'/insights';
    $names = function (User $user) use ($path) {
        app()->forgetInstance('currentBranchId');

        return array_column($this->actingAs($user, 'staff')->getJson($path)->assertOk()->json('top_items'), 'name');
    };

    expect($names($this->sales))->toBe(['Gauze']);

    grantRolePermission('client.view', ['admin', 'super_admin']);
    foreach (['admin', 'super_admin'] as $role) {
        expect($names(assignStaffRole(makeStaffUser([], 'APALIT'), $role)))->toBe(['Masks', 'Gauze'], $role);
    }
});

test('documents filter to issued delivery receipts and search by DR number', function () {
    $ready = analyticsOrder($this, '2026-11-05 09:00', 100, ['order_status' => 'ready_for_delivery', 'dr_number' => 'DR-0042']);
    analyticsOrder($this, '2026-11-06 09:00', 100, ['order_status' => 'processing']);
    $path = '/api/staff/client-order-forms';

    ($this->get)("{$path}?has_delivery_receipt=1")->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $ready->id)->assertJsonPath('counts.all', 1);
    ($this->get)("{$path}?search=dr-0042")->assertJsonCount(1, 'data');
    ($this->get)($path)->assertJsonCount(2, 'data');
    $this->actingAs(makeSalesUser('CEBU'), 'staff')->getJson("{$path}?search=DR-0042")->assertJsonCount(0, 'data');
});
