<?php

use App\Models\ClientOrderForm;
use App\Models\Item;
use App\Models\User;
use App\Services\ClientOrderFormService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

function shortPickedOrder($test, User $sales, User $picker, User $clientUser, Item $item, int $ordered, int $picked): ClientOrderForm
{
    $cof = forwardedOrder($test, $sales, $clientUser, [$item->id => $ordered]);
    $test->actingAs($picker, 'staff')->postJson("/api/staff/client-order-forms/{$cof->id}/fulfill/pick", ['item_id' => $item->id, 'quantity' => $picked])->assertOk();
    if ($picked < $ordered) {
        $test->actingAs($picker, 'staff')->postJson("/api/staff/client-order-forms/{$cof->id}/fulfill/complete")->assertOk();
    }

    return $cof->fresh();
}

test('dispatch rows carry their lines and the log separates Sales approvals from clean picks', function () {
    $sales = makeSalesUser();
    $picker = makePurchasingUser('APALIT');
    $clientUser = makeClientUser();
    $item = Item::factory()->create();
    stockAt($sales, $item, 50, '2027-06-30', 'B-1');
    $waiting = shortPickedOrder($this, $sales, $picker, $clientUser, $item, 5, 3);
    $approved = shortPickedOrder($this, $sales, $picker, $clientUser, $item, 4, 2);
    $clean = shortPickedOrder($this, $sales, $picker, $clientUser, $item, 2, 2);
    $this->actingAs($sales, 'staff')->postJson("/api/staff/client-order-forms/{$approved->id}/dispatch/approve")->assertOk();

    $this->actingAs($sales, 'staff')->getJson('/api/staff/client-order-forms/dispatch-queue')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $waiting->id)
        ->assertJsonPath('data.0.items.0.quantity', 5)
        ->assertJsonPath('data.0.items.0.quantity_picked', 3)
        ->assertJsonPath('data.0.picking_completed_at', $waiting->picking_completed_at->toIso8601String());

    $log = $this->actingAs($sales, 'staff')->getJson('/api/staff/client-order-forms/dispatch-log')->assertOk()->json('data');
    $byId = collect($log)->keyBy('id');
    expect($byId->keys()->sort()->values()->all())->toBe([$approved->id, $clean->id]);
    expect([$byId[$approved->id]['checked_by'], $byId[$approved->id]['accepted_shortfalls_count']])->toBe([$sales->name, 1]);
    expect([$byId[$clean->id]['checked_by'], $byId[$clean->id]['accepted_shortfalls_count']])->toBe([null, 0]);

    $this->actingAs(makeSalesUser('CEBU'), 'staff')->getJson('/api/staff/client-order-forms/dispatch-log')->assertOk()->assertJsonCount(0, 'data');
    $this->actingAs($picker, 'staff')->getJson('/api/staff/client-order-forms/dispatch-log')->assertForbidden();
});

test('the client list counts orders that were not cancelled and dates the last one', function () {
    $sales = makeSalesUser();
    $busy = makeClientUser(['name' => 'Busy Clinic']);
    makeClientUser(['name' => 'Quiet Clinic']);
    $item = Item::factory()->create();
    $this->travel(-10)->days();
    portalOrder($this, $busy, [$item->id => 1]);
    $this->travelBack();
    $latest = portalOrder($this, $busy, [$item->id => 2]);
    $cancelled = portalOrder($this, $busy, [$item->id => 3]);
    $this->actingAs($busy, 'client')->postJson("/api/portal/orders/{$cancelled->id}/cancel")->assertOk();

    $rows = collect($this->actingAs($sales, 'staff')->getJson('/api/staff/clients')->assertOk()->json('data'))->keyBy('name');

    expect($rows['Busy Clinic']['orders_count'])->toBe(2);
    expect($rows['Busy Clinic']['last_order_at'])->toBe($latest->created_at->toIso8601String());
    expect([$rows['Quiet Clinic']['orders_count'], $rows['Quiet Clinic']['last_order_at']])->toBe([0, null]);
});

test('zones are listed for client forms and only for client roles', function () {
    makeClientUser([], 'South Luzon');
    makeClientUser([], 'Pampanga/Bulacan');

    $this->actingAs(makeSalesUser(), 'staff')->getJson('/api/staff/zones')
        ->assertOk()
        ->assertJsonPath('0.name', 'Pampanga/Bulacan')
        ->assertJsonPath('1.name', 'South Luzon');
    $this->actingAs(makePurchasingUser('APALIT'), 'staff')->getJson('/api/staff/zones')->assertForbidden();
});

test('discounts can be searched by client or item and stay within the branch', function () {
    $sales = makeSalesUser();
    $raphael = makeClientUser(['name' => 'St. Raphael Clinic']);
    $lifeline = makeClientUser(['name' => 'Lifeline Hospital']);
    $cebuClient = makeClientUser(['name' => 'Cebu Polyclinic'], 'Pampanga/Bulacan', 'CEBU');
    $gloves = Item::factory()->create(['name' => 'Nitrile Gloves', 'sku' => 'GLV-NIT']);
    $syringe = Item::factory()->create(['name' => 'Syringe 5ml', 'sku' => 'SYR-5']);
    foreach ([[$raphael, $gloves], [$lifeline, $syringe], [$cebuClient, $gloves]] as [$clientUser, $item]) {
        $this->actingAs(makeSalesUser($clientUser->client->branch->code), 'staff')
            ->postJson('/api/staff/client-discounts', ['client_id' => clientOf($clientUser)->id, 'item_id' => $item->id, 'discount_percent' => 5])
            ->assertCreated();
    }

    $names = fn (string $query) => collect($this->actingAs($sales, 'staff')->getJson("/api/staff/client-discounts?{$query}")->assertOk()->json('data'))
        ->map(fn ($row) => $row['client']['name'].' / '.$row['item']['sku'])->sort()->values()->all();

    expect($names('search=raph'))->toBe(['St. Raphael Clinic / GLV-NIT']);
    expect($names('search=SYR'))->toBe(['Lifeline Hospital / SYR-5']);
    expect($names(''))->toBe(['Lifeline Hospital / SYR-5', 'St. Raphael Clinic / GLV-NIT']);
});

test('sales home lists what needs follow-up in the branch with this week\'s numbers', function () {
    Storage::fake('local');
    $sales = makeSalesUser();
    $picker = makePurchasingUser('APALIT');
    $clientUser = makeClientUser(['name' => 'Home Clinic']);
    $priced = Item::factory()->create();
    $unpriced = Item::factory()->create();
    stockAt($sales, $priced, 50, '2027-06-30', 'B-1');

    $waiting = shortPickedOrder($this, $sales, $picker, $clientUser, $priced, 5, 3);
    $cancelling = forwardedOrder($this, $sales, $clientUser, [$priced->id => 2]);
    $this->actingAs($clientUser, 'client')->postJson("/api/portal/orders/{$cancelling->id}/request-cancellation")->assertOk();
    $awaiting = portalOrder($this, $clientUser, [$priced->id => 1, $unpriced->id => 1]);
    $revision = portalOrder($this, $clientUser, [$priced->id => 1]);
    $this->actingAs($sales, 'staff')->postJson("/api/staff/client-order-forms/{$revision->id}/send-for-revision", ['revision_reason' => 'Confirm quantity.'])->assertOk();
    ClientOrderForm::withoutGlobalScopes()->whereKey($revision->id)->update(['updated_at' => now()->subDays(4)]);
    foreach ([30, 2] as $hoursAgo) {
        $this->actingAs($sales, 'staff')->post('/api/staff/incoming-messages', [
            'client_id' => clientOf($clientUser)->id, 'channel' => 'viber', 'received_at' => now()->subHours($hoursAgo)->toDateTimeString(),
            'attachment' => UploadedFile::fake()->create('po.pdf', 10, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertCreated();
    }
    $cebuSales = makeSalesUser('CEBU');
    stockAt($cebuSales, $priced, 10, '2027-06-30', 'CEBU-1');
    forwardedOrder($this, $cebuSales, makeClientUser([], 'Pampanga/Bulacan', 'CEBU'), [$priced->id => 1]);

    $home = $this->actingAs($sales, 'staff')->getJson('/api/staff/sales/home')->assertOk();

    $home->assertJsonPath('dispatch.count', 1)
        ->assertJsonPath('dispatch.data.0.id', $waiting->id)
        ->assertJsonPath('stale_messages.count', 1)
        ->assertJsonPath('awaiting_pricing.count', 1)
        ->assertJsonPath('awaiting_pricing.data.0.id', $awaiting->id)
        ->assertJsonPath('cancellation_requests.count', 1)
        ->assertJsonPath('cancellation_requests.data.0.id', $cancelling->id)
        ->assertJsonPath('stale_revisions.count', 1)
        ->assertJsonPath('stale_revisions.data.0.id', $revision->id)
        ->assertJsonPath('thresholds.stale_message_hours', 24)
        ->assertJsonPath('this_week.top_client.name', 'Home Clinic');
    expect($home->json('this_week.order_count'))->toBe(4);
    expect($home->json('this_week.order_value'))->toEqual(500 + 200);

    $this->actingAs($picker, 'staff')->getJson('/api/staff/sales/home')->assertForbidden();
});

test('purchasing settles a cancellation request without receiving prices, while sales still gets the full order', function () {
    $sales = makeSalesUser();
    grantRolePermission('cof.confirm_cancellation', ['purchasing']);
    $picker = makePurchasingUser('APALIT');
    $clientUser = makeClientUser();
    $item = Item::factory()->create();
    stockAt($sales, $item, 20, '2027-06-30', 'B-1');
    $declined = forwardedOrder($this, $sales, $clientUser, [$item->id => 3], 120);
    $confirmed = forwardedOrder($this, $sales, $clientUser, [$item->id => 2], 120);
    foreach ([$declined, $confirmed] as $cof) {
        $this->actingAs($clientUser, 'client')->postJson("/api/portal/orders/{$cof->id}/request-cancellation")->assertOk();
    }

    $decline = $this->actingAs($picker, 'staff')->postJson("/api/staff/client-order-forms/{$declined->id}/cancellation/decline")
        ->assertOk()
        ->assertJsonPath('cancellation_requested', false);
    expect($decline->getContent())->not->toContain('unit_cost')->not->toContain('"total"');

    $this->actingAs($sales, 'staff')->postJson("/api/staff/client-order-forms/{$confirmed->id}/cancellation/confirm")
        ->assertOk()
        ->assertJsonPath('order_status', 'cancelled')
        ->assertJsonPath('items.0.unit_cost', 120);
});

test('lifetime value adds up the billed totals of delivered and completed orders only', function () {
    $sales = makeSalesUser();
    $picker = makePurchasingUser('APALIT');
    $clientUser = makeClientUser();
    $item = Item::factory()->create();
    stockAt($sales, $item, 100, '2027-06-30', 'B-1');
    $lifetime = fn (User $viewer) => $this->actingAs($viewer, 'staff')->getJson('/api/staff/clients/'.clientOf($clientUser)->id.'/insights');
    expect($lifetime($sales)->assertOk()->json('lifetime_value'))->toEqual(0);

    $delivered = shortPickedOrder($this, $sales, $picker, $clientUser, $item, 2, 2);
    $shortDelivered = shortPickedOrder($this, $sales, $picker, $clientUser, $item, 5, 3);
    $this->actingAs($sales, 'staff')->postJson("/api/staff/client-order-forms/{$shortDelivered->id}/dispatch/approve")->assertOk();
    $completed = shortPickedOrder($this, $sales, $picker, $clientUser, $item, 4, 4);
    foreach ([$delivered, $shortDelivered, $completed] as $cof) {
        app(ClientOrderFormService::class)->markDelivered($cof->fresh());
    }
    app(ClientOrderFormService::class)->confirmReceipt($completed->fresh());

    shortPickedOrder($this, $sales, $picker, $clientUser, $item, 7, 7);
    forwardedOrder($this, $sales, $clientUser, [$item->id => 6]);
    $cancelled = forwardedOrder($this, $sales, $clientUser, [$item->id => 8]);
    $this->actingAs($clientUser, 'client')->postJson("/api/portal/orders/{$cancelled->id}/request-cancellation")->assertOk();
    $this->actingAs($sales, 'staff')->postJson("/api/staff/client-order-forms/{$cancelled->id}/cancellation/confirm")->assertOk();
    $other = shortPickedOrder($this, $sales, $picker, makeClientUser(), $item, 1, 1);
    app(ClientOrderFormService::class)->markDelivered($other->fresh());

    expect($lifetime($sales)->json('lifetime_value'))->toEqual(200 + 300 + 400);
    $lifetime(makeSalesUser('CEBU'))->assertNotFound();
    $lifetime($picker)->assertForbidden();
});

test('a cancellation request is timed from when the client asked, cleared on decline and restarted on a new request', function () {
    $this->freezeSecond();
    $sales = makeSalesUser();
    $clientUser = makeClientUser();
    $item = Item::factory()->create();
    stockAt($sales, $item, 20, '2027-06-30', 'B-1');
    $cof = forwardedOrder($this, $sales, $clientUser, [$item->id => 2]);
    $url = "/api/staff/client-order-forms/{$cof->id}";
    $request = fn () => $this->actingAs($clientUser, 'client')->postJson("/api/portal/orders/{$cof->id}/request-cancellation");

    $request()->assertOk()->assertJsonPath('cancellation_requested_at', now()->toIso8601String());
    $askedAt = now()->toIso8601String();
    $this->travel(2)->days();
    $cof->fresh()->touch();
    $request()->assertUnprocessable();

    $this->actingAs($sales, 'staff')->getJson('/api/staff/client-order-forms?cancellation_requested=1')->assertJsonPath('data.0.cancellation_requested_at', $askedAt);
    $this->actingAs($sales, 'staff')->getJson('/api/staff/sales/home')->assertJsonPath('cancellation_requests.data.0.cancellation_requested_at', $askedAt);

    $this->actingAs($sales, 'staff')->postJson("{$url}/cancellation/decline")->assertOk()->assertJsonPath('cancellation_requested_at', null);
    $request()->assertOk();
    $this->actingAs($sales, 'staff')->getJson($url)->assertJsonPath('cancellation_requested_at', now()->toIso8601String());
});

test('sales home lists the cancellation request that has waited longest first, whatever was edited last', function () {
    $sales = makeSalesUser();
    $clientUser = makeClientUser();
    $item = Item::factory()->create();
    stockAt($sales, $item, 20, '2027-06-30', 'B-1');
    $newer = forwardedOrder($this, $sales, $clientUser, [$item->id => 1]);
    $older = forwardedOrder($this, $sales, $clientUser, [$item->id => 1]);
    foreach ([$older, $newer] as $cof) {
        $this->actingAs($clientUser, 'client')->postJson("/api/portal/orders/{$cof->id}/request-cancellation")->assertOk();
        $this->travel(1)->hours();
    }
    $older->fresh()->touch();

    expect($this->actingAs($sales, 'staff')->getJson('/api/staff/sales/home')->json('cancellation_requests.data.*.id'))->toBe([$older->id, $newer->id]);
});

test('the cancellation time migration backfills open requests only', function () {
    $sales = makeSalesUser();
    $clientUser = makeClientUser();
    $item = Item::factory()->create();
    stockAt($sales, $item, 20, '2027-06-30', 'B-1');
    $open = forwardedOrder($this, $sales, $clientUser, [$item->id => 1]);
    $none = forwardedOrder($this, $sales, $clientUser, [$item->id => 1]);
    $this->actingAs($clientUser, 'client')->postJson("/api/portal/orders/{$open->id}/request-cancellation")->assertOk();
    $lastUpdate = now()->subDays(3)->startOfSecond();
    ClientOrderForm::withoutGlobalScopes()->whereKey($open->id)->update(['updated_at' => $lastUpdate]);

    $migration = require database_path('migrations/2026_11_29_000001_add_cancellation_requested_at_to_client_order_forms_table.php');
    $migration->down();
    $migration->up();

    expect($open->fresh()->cancellation_requested_at->equalTo($lastUpdate))->toBeTrue();
    expect($open->fresh()->updated_at->equalTo($lastUpdate))->toBeTrue();
    expect($none->fresh()->cancellation_requested_at)->toBeNull();
});
