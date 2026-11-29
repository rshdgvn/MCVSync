<?php

use App\Models\ClientOrderForm;
use App\Models\ClientSubmission;
use App\Models\IdempotencyKey;
use App\Models\Item;
use App\Models\Payment;
use Illuminate\Support\Str;

function shortDispatchedOrder($test): array
{
    $sales = makeSalesUser();
    $picker = makePurchasingUser('APALIT');
    $clientUser = makeClientUser();
    $picked = Item::factory()->create(['name' => 'Gauze']);
    $missing = Item::factory()->create(['name' => 'Face Shield']);
    stockAt($sales, $picked, 20, '2027-06-30', 'GZE-1');
    stockAt($sales, $missing, 20, '2027-06-30', 'FSH-1');
    $cof = forwardedOrder($test, $sales, $clientUser, [$picked->id => 10, $missing->id => 5], 100);
    $url = "/api/staff/client-order-forms/{$cof->id}";
    $test->actingAs($picker, 'staff')->postJson("{$url}/fulfill/pick", ['item_id' => $picked->id, 'quantity' => 6])->assertOk();
    $test->actingAs($picker, 'staff')->postJson("{$url}/fulfill/complete")->assertOk();
    $test->actingAs($sales, 'staff')->postJson("{$url}/dispatch/hold", ['note' => 'SECRET hold note'])->assertOk();

    return [$clientUser, $cof->fresh(), $sales, $picked];
}

test('the portal shows the client note and never the remarks Sales wrote', function () {
    $sales = makeSalesUser();
    $clientUser = makeClientUser();
    $cof = portalOrder($this, $clientUser, [Item::factory()->create()->id => 2], 'Please deliver before noon.');
    $this->actingAs($sales, 'staff')->patchJson("/api/staff/client-order-forms/{$cof->id}", ['remarks' => 'SECRET client pays late'])->assertOk();

    $response = $this->actingAs($clientUser, 'client')->getJson("/api/portal/orders/{$cof->id}")
        ->assertOk()
        ->assertJsonPath('notes', 'Please deliver before noon.');

    expect($response->getContent())->not->toContain('SECRET');
});

test('a manual order shows no note, even when a submission shares its source id', function () {
    $clientUser = makeClientUser();
    $submission = ClientSubmission::create(['client_id' => clientOf(makeClientUser())->id, 'notes' => 'SECRET other client', 'submitted_at' => now()]);
    $cof = portalOrder($this, $clientUser, [Item::factory()->create()->id => 1]);
    $cof->update(['source_type' => 'manual', 'source_id' => $submission->id, 'remarks' => 'SECRET staff remark']);

    $response = $this->actingAs($clientUser, 'client')->getJson("/api/portal/orders/{$cof->id}")->assertOk()->assertJsonPath('notes', null);

    expect($response->getContent())->not->toContain('SECRET');
});

test('a short order under review looks like any processing order', function () {
    [$clientUser, $cof] = shortDispatchedOrder($this);

    $response = $this->actingAs($clientUser, 'client')->getJson("/api/portal/orders/{$cof->id}")
        ->assertOk()
        ->assertJsonPath('order_status', 'processing')
        ->assertJsonPath('items.0.quantity', 10)
        ->assertJsonCount(2, 'items');

    expect(array_keys($response->json()))->toBe([
        'id', 'order_number', 'delivery_receipt_number', 'order_status', 'payment_status', 'payment_due_date',
        'cancellation_requested', 'cancellation_requested_at', 'forwarded_at', 'ready_for_delivery_at', 'completed_at', 'cancelled_at', 'revision_reason',
        'terms', 'request_delivery_date', 'requested_delivery_date', 'client_po_number', 'notes', 'delivery_date', 'received_by', 'issue', 'items', 'total', 'created_at',
    ]);
    expect(array_keys($response->json('items.0')))->toBe(['item', 'quantity', 'unit_cost', 'discount_percent', 'total']);
    expect($response->getContent())->not->toContain('SECRET');
});

test('from ready for delivery on the portal shows only what was picked and billed', function () {
    [$clientUser, $cof, $sales] = shortDispatchedOrder($this);
    $this->actingAs($sales, 'staff')->postJson("/api/staff/client-order-forms/{$cof->id}/dispatch/approve", ['note' => 'SECRET approved short'])->assertOk();

    $response = $this->actingAs($clientUser, 'client')->getJson("/api/portal/orders/{$cof->id}")
        ->assertOk()
        ->assertJsonPath('order_status', 'ready_for_delivery')
        ->assertJsonCount(1, 'items')
        ->assertJsonPath('items.0.item.name', 'Gauze')
        ->assertJsonPath('items.0.quantity', 6)
        ->assertJsonPath('items.0.total', 600)
        ->assertJsonPath('total', 600);
    $this->actingAs($clientUser, 'client')->getJson('/api/portal/orders')
        ->assertJsonPath('data.0.items_count', 1)
        ->assertJsonPath('data.0.total', 600);

    expect($response->getContent())->not->toContain('SECRET')->not->toContain('Face Shield');
});

test('a cancelled order shows no amount that could reveal what was picked', function () {
    [$clientUser, $cof, $sales] = shortDispatchedOrder($this);
    $this->actingAs($sales, 'staff')->postJson("/api/staff/client-order-forms/{$cof->id}/dispatch/approve")->assertOk();
    $this->actingAs($clientUser, 'client')->postJson("/api/portal/orders/{$cof->id}/request-cancellation")->assertOk();
    $this->actingAs($sales, 'staff')->postJson("/api/staff/client-order-forms/{$cof->id}/cancellation/confirm")->assertOk();

    $this->actingAs($clientUser, 'client')->getJson("/api/portal/orders/{$cof->id}")
        ->assertJsonPath('order_status', 'cancelled')
        ->assertJsonPath('items.0.quantity', 10)
        ->assertJsonPath('items.0.total', null)
        ->assertJsonPath('total', null);
    $this->actingAs($clientUser, 'client')->getJson('/api/portal/orders')->assertJsonPath('data.0.total', null);
});

test('orders filter by status and count only the signed-in client', function () {
    $clientUser = makeClientUser();
    $item = Item::factory()->create();
    $pending = portalOrder($this, $clientUser, [$item->id => 1]);
    $cancelled = portalOrder($this, $clientUser, [$item->id => 1]);
    $this->actingAs($clientUser, 'client')->postJson("/api/portal/orders/{$cancelled->id}/cancel")->assertOk();
    portalOrder($this, makeClientUser(), [$item->id => 1]);

    $this->actingAs($clientUser, 'client')->getJson('/api/portal/orders?status=pending_approval')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $pending->id)
        ->assertJsonPath('counts.all', 2)
        ->assertJsonPath('counts.pending_approval', 1)
        ->assertJsonPath('counts.cancelled', 1)
        ->assertJsonPath('counts.completed', 0);
    $this->actingAs($clientUser, 'client')->getJson('/api/portal/orders?status=anything')
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['status']);
    $this->actingAs($clientUser, 'client')->getJson("/api/portal/orders?client_id={$pending->client_id}&status=cancelled")
        ->assertJsonPath('data.0.id', $cancelled->id);
});

test('another client cannot act on or filter into an order', function (string $action, array $body) {
    $cof = portalOrder($this, makeClientUser(), [Item::factory()->create()->id => 1]);
    $intruder = makeClientUser();

    $this->actingAs($intruder, 'client')->postJson("/api/portal/orders/{$cof->id}/{$action}", $body)->assertNotFound();
    $this->actingAs($intruder, 'client')->getJson("/api/portal/orders?client_id={$cof->client_id}")->assertJsonCount(0, 'data')->assertJsonPath('counts.all', 0);
    expect($cof->fresh()->order_status)->toBe('pending_approval');
})->with([
    'confirm' => ['confirm', []],
    'cancel' => ['cancel', []],
    'request cancellation' => ['request-cancellation', []],
    'report issue' => ['report-issue', ['description' => 'Not mine']],
    'resubmit' => ['resubmit', fn () => ['items' => [['item_id' => Item::factory()->create()->id, 'quantity' => 1]]]],
]);

test('the portal shows the payment due date but no payment internals', function () {
    [$clientUser, $cof, $sales] = shortDispatchedOrder($this);
    $this->actingAs($sales, 'staff')->postJson("/api/staff/client-order-forms/{$cof->id}/dispatch/approve")->assertOk();
    ClientOrderForm::withoutGlobalScopes()->whereKey($cof->id)->update(['order_status' => 'delivered']);
    $this->actingAs($clientUser, 'client')->getJson("/api/portal/orders/{$cof->id}")->assertJsonPath('payment_due_date', null);
    $this->actingAs($clientUser, 'client')->postJson("/api/portal/orders/{$cof->id}/confirm")->assertOk();
    $payment = Payment::sole();
    $payment->update(['status' => 'paid', 'method' => 'bank_transfer', 'reference_note' => 'SECRET deposit slip']);

    $response = $this->actingAs($clientUser, 'client')->getJson("/api/portal/orders/{$cof->id}")
        ->assertJsonPath('payment_status', 'paid')
        ->assertJsonPath('payment_due_date', $payment->expected_payment_date->toDateString());

    expect($response->getContent())->not->toContain('SECRET')->not->toContain('bank_transfer');
});

test('timeline dates follow the order', function () {
    [$clientUser, $cof, $sales] = shortDispatchedOrder($this);
    $url = "/api/portal/orders/{$cof->id}";

    $processing = $this->actingAs($clientUser, 'client')->getJson($url)->assertJsonPath('ready_for_delivery_at', null);
    expect($processing->json('forwarded_at'))->not->toBeNull();

    $this->actingAs($clientUser, 'client')->postJson("{$url}/request-cancellation")->assertOk();
    expect($this->actingAs($clientUser, 'client')->getJson($url)->json('cancellation_requested_at'))->not->toBeNull();
    $this->actingAs($sales, 'staff')->postJson("/api/staff/client-order-forms/{$cof->id}/cancellation/decline")->assertOk();
    expect($this->actingAs($clientUser, 'client')->getJson($url)->json('cancellation_requested_at'))->toBeNull();

    $this->actingAs($sales, 'staff')->postJson("/api/staff/client-order-forms/{$cof->id}/dispatch/approve")->assertOk();
    expect($this->actingAs($clientUser, 'client')->getJson($url)->json('ready_for_delivery_at'))->not->toBeNull();
});

test('submitting twice with the same key creates one order', function () {
    $clientUser = makeClientUser();
    $body = ['items' => [['item_id' => Item::factory()->create()->id, 'quantity' => 3]], 'notes' => null];
    $headers = ['Idempotency-Key' => (string) Str::uuid()];

    $first = $this->actingAs($clientUser, 'client')->postJson('/api/portal/orders', $body, $headers)->assertCreated();
    $second = $this->actingAs($clientUser, 'client')->postJson('/api/portal/orders', $body, $headers)
        ->assertCreated()
        ->assertHeader('Idempotent-Replayed', 'true');

    expect($second->json('id'))->toBe($first->json('id'));
    expect(ClientOrderForm::withoutGlobalScopes()->count())->toBe(1);
    expect(ClientSubmission::count())->toBe(1);

    $body['items'][0]['quantity'] = 4;
    $this->actingAs($clientUser, 'client')->postJson('/api/portal/orders', $body, $headers)->assertConflict();
});

test('a key belongs to one client and a refused submission does not use it up', function () {
    $item = Item::factory()->create();
    $headers = ['Idempotency-Key' => (string) Str::uuid()];
    $body = ['items' => [['item_id' => $item->id, 'quantity' => 1]]];
    $first = makeClientUser();

    $this->actingAs($first, 'client')->postJson('/api/portal/orders', ['items' => []], $headers)->assertUnprocessable();
    expect(IdempotencyKey::count())->toBe(0);
    $mine = $this->actingAs($first, 'client')->postJson('/api/portal/orders', $body, $headers)->assertCreated();
    $theirs = $this->actingAs(makeClientUser(), 'client')->postJson('/api/portal/orders', $body, $headers)->assertCreated();

    expect($theirs->json('id'))->not->toBe($mine->json('id'));
    $this->actingAs($first, 'client')->postJson('/api/portal/orders', $body, ['Idempotency-Key' => 'not-a-uuid'])->assertUnprocessable();
});
