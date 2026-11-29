<?php

use App\Models\ClientOrderForm;
use App\Models\Item;
use Illuminate\Support\Facades\DB;

const OUTCOME_MIGRATION = 'migrations/2026_11_30_000001_add_outcome_timestamps_to_client_order_forms_table.php';

beforeEach(function () {
    $this->freezeSecond();
    $this->sales = makeSalesUser();
    $this->client = makeClientUser();
    $this->item = Item::factory()->create();
    stockAt($this->sales, $this->item, 50, '2027-06-30', 'B-1');
});

test('confirming receipt dates the completion once, for staff and the client', function () {
    $cof = forwardedOrder($this, $this->sales, $this->client, [$this->item->id => 2]);
    ClientOrderForm::withoutGlobalScopes()->whereKey($cof->id)->update(['order_status' => 'delivered']);
    $this->travel(2)->days();
    $completedAt = now()->toIso8601String();

    $this->actingAs($this->client, 'client')->postJson("/api/portal/orders/{$cof->id}/confirm")
        ->assertOk()
        ->assertJsonPath('completed_at', $completedAt)
        ->assertJsonPath('cancelled_at', null);
    $this->travel(1)->days();
    $this->actingAs($this->client, 'client')->postJson("/api/portal/orders/{$cof->id}/confirm")->assertUnprocessable();
    $cof->fresh()->touch();

    $this->actingAs($this->sales, 'staff')->getJson("/api/staff/client-order-forms/{$cof->id}")->assertJsonPath('completed_at', $completedAt);
});

test('cancelling a pending order dates the cancellation', function () {
    $cof = portalOrder($this, $this->client, [$this->item->id => 2]);
    $this->travel(1)->days();

    $this->actingAs($this->client, 'client')->postJson("/api/portal/orders/{$cof->id}/cancel")
        ->assertOk()
        ->assertJsonPath('cancelled_at', now()->toIso8601String())
        ->assertJsonPath('completed_at', null);
});

test('a confirmed cancellation request is dated when staff confirm it, not when the client asked', function () {
    $cof = forwardedOrder($this, $this->sales, $this->client, [$this->item->id => 2]);
    $this->actingAs($this->client, 'client')->postJson("/api/portal/orders/{$cof->id}/request-cancellation")->assertOk()->assertJsonPath('cancelled_at', null);
    $this->travel(3)->days();

    $this->actingAs($this->sales, 'staff')->postJson("/api/staff/client-order-forms/{$cof->id}/cancellation/confirm")
        ->assertOk()
        ->assertJsonPath('cancelled_at', now()->toIso8601String());
});

test('a refused cancellation leaves no date', function () {
    $cof = forwardedOrder($this, $this->sales, $this->client, [$this->item->id => 2]);

    $this->actingAs($this->client, 'client')->postJson("/api/portal/orders/{$cof->id}/cancel")->assertUnprocessable();

    expect($cof->fresh()->cancelled_at)->toBeNull();
});

test('the migration backfills only orders that already ended, from their last update', function () {
    $orders = collect(['completed', 'cancelled', 'processing'])->mapWithKeys(function (string $status) {
        $cof = portalOrder($this, $this->client, [$this->item->id => 1]);
        DB::table('client_order_forms')->where('id', $cof->id)->update(['order_status' => $status, 'updated_at' => '2026-10-05 08:00:00']);

        return [$status => $cof->id];
    });
    $migration = require database_path(OUTCOME_MIGRATION);
    $migration->down();
    $migration->up();
    $dates = fn (string $status) => ClientOrderForm::withoutGlobalScopes()->find($orders[$status])->only(['completed_at', 'cancelled_at']);

    expect($dates('completed')['completed_at']->toDateTimeString())->toBe('2026-10-05 08:00:00');
    expect($dates('completed')['cancelled_at'])->toBeNull();
    expect($dates('cancelled')['cancelled_at']->toDateTimeString())->toBe('2026-10-05 08:00:00');
    expect($dates('cancelled')['completed_at'])->toBeNull();
    expect(array_filter($dates('processing')))->toBe([]);
});
