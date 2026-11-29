<?php

use App\Models\ClientOrderForm;
use App\Models\ClientSubmission;
use App\Models\Item;
use App\Support\BusinessDate;
use Carbon\CarbonImmutable;

beforeEach(function () {
    $this->sales = makeSalesUser();
    $this->client = makeClientUser();
    $this->item = Item::factory()->create();
    $this->order = fn (array $fields) => $this->actingAs($this->client, 'client')
        ->postJson('/api/portal/orders', ['items' => [['item_id' => $this->item->id, 'quantity' => 2]], ...$fields]);
});

test('the delivery date and PO number reach the submission, the COF, Sales and the client', function () {
    $date = BusinessDate::today()->addDays(5)->toDateString();

    $id = ($this->order)(['request_delivery_date' => $date, 'client_po_number' => '  PO-7781  '])
        ->assertCreated()
        ->assertJsonPath('requested_delivery_date', $date)
        ->assertJsonPath('client_po_number', 'PO-7781')
        ->json('id');

    $submission = ClientSubmission::sole();
    expect($submission->request_delivery_date->toDateString())->toBe($date);
    expect($submission->client_po_number)->toBe('PO-7781');
    $this->actingAs($this->sales, 'staff')->getJson("/api/staff/client-order-forms/{$id}")
        ->assertJsonPath('request_delivery_date', $date)
        ->assertJsonPath('client_po_number', 'PO-7781')
        ->assertJsonPath('source.request_delivery_date', $date)
        ->assertJsonPath('source.client_po_number', 'PO-7781');
});

test('both fields are optional', function (array $fields) {
    ($this->order)($fields)
        ->assertCreated()
        ->assertJsonPath('requested_delivery_date', null)
        ->assertJsonPath('client_po_number', null);
})->with([
    'left out' => [[]],
    'blank' => [['request_delivery_date' => '', 'client_po_number' => '   ']],
]);

test('a past or malformed delivery date and an overlong PO number are refused', function (array $fields, string $field, ?string $message) {
    ($this->order)($fields)->assertUnprocessable()->assertJsonValidationErrors($message ? [$field => $message] : [$field]);

    expect(ClientOrderForm::withoutGlobalScopes()->count())->toBe(0);
})->with([
    'yesterday' => [fn () => ['request_delivery_date' => BusinessDate::today()->subDay()->toDateString()], 'request_delivery_date', 'Choose today or a later delivery date.'],
    'not a date' => [['request_delivery_date' => 'next week'], 'request_delivery_date', null],
    'another format' => [['request_delivery_date' => '12/25/2030'], 'request_delivery_date', null],
    '101 characters' => [['client_po_number' => str_repeat('P', 101)], 'client_po_number', null],
]);

test('today means the business day, not the server day', function () {
    $this->travelTo(CarbonImmutable::parse('2026-12-01 17:00:00', 'UTC'));

    ($this->order)(['request_delivery_date' => '2026-12-01'])->assertUnprocessable();
    ($this->order)(['request_delivery_date' => '2026-12-02', 'client_po_number' => str_repeat('P', 100)])->assertCreated();
});

test('the confirmed date Sales sets stays apart from the date the client asked for', function () {
    $asked = BusinessDate::today()->addDays(2)->toDateString();
    $confirmed = BusinessDate::today()->addDays(6)->toDateString();
    $id = ($this->order)(['request_delivery_date' => $asked, 'client_po_number' => 'PO-1'])->json('id');

    $this->actingAs($this->sales, 'staff')->patchJson("/api/staff/client-order-forms/{$id}", ['request_delivery_date' => $confirmed])
        ->assertOk()
        ->assertJsonPath('source.request_delivery_date', $asked)
        ->assertJsonPath('client_po_number', 'PO-1');
    $this->actingAs($this->client, 'client')->getJson("/api/portal/orders/{$id}")
        ->assertJsonPath('request_delivery_date', $confirmed)
        ->assertJsonPath('requested_delivery_date', $asked);
});

test('resubmitting replaces both fields everywhere and validates the date again', function () {
    $id = ($this->order)(['request_delivery_date' => BusinessDate::today()->addDay()->toDateString(), 'client_po_number' => 'PO-OLD'])->json('id');
    $this->actingAs($this->sales, 'staff')->postJson("/api/staff/client-order-forms/{$id}/send-for-revision", ['revision_reason' => 'Check the date'])->assertOk();
    $this->travel(3)->days();
    $items = [['item_id' => $this->item->id, 'quantity' => 1]];
    $resubmit = fn (array $fields) => $this->actingAs($this->client, 'client')->postJson("/api/portal/orders/{$id}/resubmit", ['items' => $items, ...$fields]);

    $resubmit(['request_delivery_date' => BusinessDate::today()->subDay()->toDateString()])->assertUnprocessable()->assertJsonValidationErrors(['request_delivery_date']);
    $date = BusinessDate::today()->addDays(2)->toDateString();
    $resubmit(['request_delivery_date' => $date, 'client_po_number' => 'PO-NEW'])
        ->assertOk()
        ->assertJsonPath('requested_delivery_date', $date)
        ->assertJsonPath('request_delivery_date', $date)
        ->assertJsonPath('client_po_number', 'PO-NEW');

    expect(ClientSubmission::sole()->client_po_number)->toBe('PO-NEW');
    expect(ClientOrderForm::withoutGlobalScopes()->find($id)->client_po_number)->toBe('PO-NEW');
});

test('a manual COF shows no client request, even when a submission shares its source id', function () {
    $id = ($this->order)(['request_delivery_date' => BusinessDate::today()->addDay()->toDateString()])->json('id');
    ClientOrderForm::withoutGlobalScopes()->whereKey($id)->update(['source_type' => 'manual']);

    $this->actingAs($this->client, 'client')->getJson("/api/portal/orders/{$id}")->assertJsonPath('requested_delivery_date', null);
});

test('the pick queue puts the date the client asked for first', function () {
    stockAt($this->sales, $this->item, 50, '2027-06-30', 'B-1');
    priceFor($this->client, $this->item, 100, $this->sales);
    $later = ($this->order)(['request_delivery_date' => BusinessDate::today()->addDays(9)->toDateString()])->json('id');
    $undated = ($this->order)([])->json('id');
    $sooner = ($this->order)(['request_delivery_date' => BusinessDate::today()->addDay()->toDateString()])->json('id');
    foreach ([$later, $undated, $sooner] as $id) {
        $this->actingAs($this->sales, 'staff')->postJson("/api/staff/client-order-forms/{$id}/forward")->assertOk();
    }

    $queue = $this->actingAs(makePurchasingUser('APALIT'), 'staff')->getJson('/api/staff/client-order-forms/fulfillment-queue')->assertOk();

    expect(array_column($queue->json('data'), 'id'))->toBe([$sooner, $later, $undated]);
});

test('resending the same order with a changed PO number under the same key is refused', function () {
    $headers = ['Idempotency-Key' => '0b7c2a52-5d35-4a7e-9a4e-2f5f7b0a1c11'];
    $body = ['items' => [['item_id' => $this->item->id, 'quantity' => 2]], 'client_po_number' => 'PO-1'];

    $this->actingAs($this->client, 'client')->postJson('/api/portal/orders', $body, $headers)->assertCreated();
    $this->actingAs($this->client, 'client')->postJson('/api/portal/orders', [...$body, 'client_po_number' => 'PO-2'], $headers)->assertConflict();

    expect(ClientOrderForm::withoutGlobalScopes()->count())->toBe(1);
});
