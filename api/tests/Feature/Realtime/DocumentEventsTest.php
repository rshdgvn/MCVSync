<?php

use App\Events\ClientOrderFormStatusChanged;
use App\Events\DiscrepancyChanged;
use App\Events\DocumentBroadcast;
use App\Events\IncomingMessageLogged;
use App\Events\PaymentStatusChanged;
use App\Events\PortalOrderChanged;
use App\Events\PurchaseOrderStatusChanged;
use App\Events\StockLevelChanged;
use App\Events\TransferStatusChanged;
use App\Models\ClientOrderForm;
use App\Models\Discrepancy;
use App\Models\Item;
use App\Models\Payment;
use App\Models\PurchaseOrder;
use App\Models\Supplier;
use App\Models\TransferRequest;
use App\Models\User;
use App\Services\ClientOrderFormService;
use App\Services\DeliveryService;
use App\Services\DiscrepancyService;
use App\Services\IncomingMessageService;
use App\Services\PaymentService;
use App\Services\PurchaseOrderService;
use App\Services\ReceivingService;
use App\Services\TransferService;
use App\Support\BusinessDate;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Contracts\Broadcasting\Broadcaster;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;

const DOCUMENT_EVENTS = [
    ClientOrderFormStatusChanged::class,
    PortalOrderChanged::class,
    TransferStatusChanged::class,
    PurchaseOrderStatusChanged::class,
    PaymentStatusChanged::class,
    DiscrepancyChanged::class,
    IncomingMessageLogged::class,
];

const PAYLOAD_KEYS = [
    ClientOrderFormStatusChanged::class => ['cof_id', 'branch_id', 'client_id', 'status', 'flags', 'changed_at'],
    PortalOrderChanged::class => ['cof_id', 'status', 'cancellation_requested', 'changed_at'],
    TransferStatusChanged::class => ['transfer_id', 'requesting_branch_id', 'fulfilling_branch_id', 'status', 'changed_at'],
    PurchaseOrderStatusChanged::class => ['purchase_order_id', 'branch_id', 'status', 'source', 'changed_at'],
    PaymentStatusChanged::class => ['payment_id', 'cof_id', 'branch_id', 'client_id', 'status', 'changed_at'],
    DiscrepancyChanged::class => ['discrepancy_id', 'reference_type', 'reference_id', 'branch_id', 'resolved', 'changed_at'],
    IncomingMessageLogged::class => ['message_id', 'branch_id', 'changed_at'],
];

function recordEvents(callable $work): array
{
    Event::fake(DOCUMENT_EVENTS);
    $work();

    return collect(DOCUMENT_EVENTS)
        ->flatMap(fn (string $event) => Event::dispatched($event)->map(fn (array $arguments) => $arguments[0]))
        ->all();
}

function eventsOf(array $events, string $class): array
{
    return array_values(array_filter($events, fn (DocumentBroadcast $event) => $event instanceof $class));
}

function channelsOf(DocumentBroadcast $event): array
{
    return array_map(fn ($channel) => $channel->name, $event->broadcastOn());
}

beforeEach(function () {
    Storage::fake('local');
    $this->sales = makeSalesUser();
    $this->picker = makePurchasingUser('APALIT');
    $this->client = makeClientUser();
    $this->item = Item::factory()->create();
    stockAt($this->sales, $this->item, 100, '2028-06-30', 'B-1');
    $this->orders = app(ClientOrderFormService::class);
    $this->forwarded = fn (int $quantity = 5): ClientOrderForm => forwardedOrder($this, $this->sales, $this->client, [$this->item->id => $quantity]);
    $this->picked = function (int $quantity = 5, int $picked = 5) {
        $cof = ($this->forwarded)($quantity);
        $this->orders->pick($cof, ['item_id' => $this->item->id, 'quantity' => $picked], $this->picker->employee, null);

        return $cof->fresh();
    };
    $this->branch = $this->sales->employee->branch_id;
    $this->clientId = clientOf($this->client)->id;
});

test('every order transition tells the branch its new status and flags', function (string $transition, string $status, array $flags, bool $clientHears) {
    $actor = $this->sales->employee;
    $short = function () {
        $cof = ($this->picked)(5, 2);
        $this->orders->completePicking($cof, null);

        return $cof->fresh();
    };
    $requested = function () {
        $cof = ($this->forwarded)();
        $this->orders->requestCancellation($cof);

        return $cof->fresh();
    };
    $delivered = function () {
        $cof = ($this->picked)();
        $this->orders->markDelivered($cof);

        return $cof->fresh();
    };
    $pending = fn () => portalOrder($this, $this->client, [$this->item->id => 5]);
    [$setup, $act] = match ($transition) {
        'submitted' => [fn () => null, fn () => $pending()],
        'sent for revision' => [$pending, fn ($cof) => $this->orders->sendForRevision($cof, 'SECRET reason')],
        'resubmitted' => [function () use ($pending) {
            return $this->orders->sendForRevision($pending(), 'Why');
        }, fn ($cof) => $this->orders->resubmit($cof, [['item_id' => $this->item->id, 'quantity' => 1]], null, ['request_delivery_date' => null, 'client_po_number' => null])],
        'forwarded' => [function () use ($pending) {
            priceFor($this->client, $this->item, 100, $this->sales);

            return $pending();
        }, fn ($cof) => $this->orders->forward($cof, $actor)],
        'cancelled while pending' => [$pending, fn ($cof) => $this->orders->cancel($cof)],
        'picked short' => [fn () => ($this->picked)(5, 2), fn ($cof) => $this->orders->completePicking($cof, null)],
        'held' => [$short, fn ($cof) => $this->orders->holdDispatch($cof, $actor, 'SECRET hold note')],
        'dispatch approved' => [$short, fn ($cof) => $this->orders->approveDispatch($cof, $actor, 'SECRET note')],
        'fully picked' => [fn () => ($this->forwarded)(), fn ($cof) => $this->orders->pick($cof, ['item_id' => $this->item->id, 'quantity' => 5], $this->picker->employee, null)],
        'cancellation requested' => [fn () => ($this->forwarded)(), fn ($cof) => $this->orders->requestCancellation($cof)],
        'cancellation declined' => [$requested, fn ($cof) => $this->orders->declineCancellation($cof)],
        'cancellation confirmed' => [$requested, fn ($cof) => $this->orders->confirmCancellation($cof, $actor)],
        'delivered' => [fn () => ($this->picked)(), fn ($cof) => $this->orders->markDelivered($cof)],
        'received' => [$delivered, fn ($cof) => $this->orders->confirmReceipt($cof)],
        'issue reported' => [$delivered, fn ($cof) => $this->orders->reportIssue($cof, 'SECRET issue')],
    };
    $cof = $setup();

    $events = recordEvents(fn () => $act($cof));

    $changes = eventsOf($events, ClientOrderFormStatusChanged::class);
    expect($changes)->toHaveCount(1);
    $payload = $changes[0]->broadcastWith();
    expect($payload['status'])->toBe($status);
    expect($payload['flags'])->toBe(array_combine(['cancellation_requested', 'dispatch_hold', 'picking_completed'], $flags));
    expect($payload['client_id'])->toBe($this->clientId);
    expect(channelsOf($changes[0]))->toBe(["private-branch.{$this->branch}.orders"]);

    $portal = eventsOf($events, PortalOrderChanged::class);
    expect($portal !== [])->toBe($clientHears);
    foreach ($portal as $event) {
        expect(channelsOf($event))->toBe(["private-client.{$this->clientId}.orders"]);
        expect($event->broadcastWith()['status'])->toBe($status);
    }
})->with([
    ['submitted', 'pending_approval', [false, false, false], true],
    ['sent for revision', 'needs_revision', [false, false, false], true],
    ['resubmitted', 'pending_approval', [false, false, false], true],
    ['forwarded', 'processing', [false, false, false], true],
    ['cancelled while pending', 'cancelled', [false, false, false], true],
    ['picked short', 'processing', [false, false, true], false],
    ['held', 'processing', [false, true, true], false],
    ['dispatch approved', 'ready_for_delivery', [false, false, true], true],
    ['fully picked', 'ready_for_delivery', [false, false, true], true],
    ['cancellation requested', 'processing', [true, false, false], true],
    ['cancellation declined', 'processing', [false, false, false], true],
    ['cancellation confirmed', 'cancelled', [false, false, false], true],
    ['delivered', 'delivered', [false, false, true], true],
    ['received', 'completed', [false, false, true], true],
    ['issue reported', 'delivered', [false, false, true], true],
]);

test('a partial pick changes no status and sends nothing', function () {
    $cof = ($this->forwarded)();

    expect(recordEvents(fn () => $this->orders->pick($cof, ['item_id' => $this->item->id, 'quantity' => 2], $this->picker->employee, null)))->toBe([]);
});

test('a manual COF tells the branch and its client', function () {
    $message = app(IncomingMessageService::class)->log(clientOf($this->client), 'email', UploadedFile::fake()->create('po.pdf', 5, 'application/pdf'), null, null, $this->sales->employee);

    $events = recordEvents(fn () => $this->orders->createManual(['client_id' => $this->clientId, 'incoming_message_id' => $message->id], [['item_id' => $this->item->id, 'quantity' => 1]], $this->sales->employee));

    expect(eventsOf($events, ClientOrderFormStatusChanged::class))->toHaveCount(1);
    expect(eventsOf($events, PortalOrderChanged::class))->toHaveCount(1);
});

test('transfers tell both branches at every step', function (string $step, string $status) {
    $requester = makePurchasingUser('CEBU');
    $approver = $this->picker->employee;
    $service = app(TransferService::class);
    $create = fn () => $service->create([], [['item_id' => $this->item->id, 'quantity' => 2]], $requester->employee, $requester->employee->branch_id);
    $approved = fn () => $service->approve($create(), $approver, null);
    $shipped = function () use ($approved, $service) {
        $transfer = $approved();
        $transfer->items()->update(['quantity_picked' => 2]);

        return $service->ship($transfer->fresh(), null);
    };
    [$setup, $act] = match ($step) {
        'created' => [fn () => null, fn () => $create()],
        'approved' => [$create, fn ($transfer) => $service->approve($transfer, $approver, null)],
        'declined' => [$create, fn ($transfer) => $service->decline($transfer, $approver, null, 'SECRET reason')],
        'shipped' => [function () use ($approved) {
            $transfer = $approved();
            $transfer->items()->update(['quantity_picked' => 2]);

            return $transfer->fresh();
        }, fn ($transfer) => $service->ship($transfer, null)],
        'cancelled' => [$create, fn ($transfer) => $service->cancel($transfer, null)],
        'received' => [function () use ($shipped) {
            $transfer = $shipped();
            $transfer->items()->update(['quantity_received' => 2]);

            return $transfer->fresh();
        }, fn ($transfer) => app(ReceivingService::class)->complete($transfer, null)],
    };
    $transfer = $setup();

    $changes = eventsOf(recordEvents(fn () => $act($transfer)), TransferStatusChanged::class);

    expect($changes)->toHaveCount(1);
    expect($changes[0]->status)->toBe($status);
    expect(channelsOf($changes[0]))->toBe(["private-branch.{$requester->employee->branch_id}.purchasing", "private-branch.{$this->branch}.purchasing"]);
})->with([
    ['created', 'awaiting_approval'],
    ['approved', 'pending'],
    ['declined', 'declined'],
    ['shipped', 'shipped'],
    ['cancelled', 'cancelled'],
    ['received', 'closed'],
]);

function realtimePurchaseOrder($test): PurchaseOrder
{
    return app(PurchaseOrderService::class)->create(
        ['supplier_id' => Supplier::factory()->create()->id, 'branch_id' => $test->branch],
        [['item_id' => $test->item->id, 'quantity_ordered' => 4, 'unit_cost' => 987.65]],
        $test->picker->employee,
    );
}

test('purchase orders tell their branch at every step', function (string $step, string $status, string $source) {
    $service = app(PurchaseOrderService::class);
    $create = fn () => realtimePurchaseOrder($this);
    $lowItem = Item::factory()->create(['reorder_point' => 5, 'reorder_quantity' => 10, 'preferred_supplier_id' => Supplier::factory()->create()->id]);
    $draft = fn () => $service->draftForLowStock($lowItem->id, $this->branch);
    [$setup, $act] = match ($step) {
        'created' => [fn () => null, fn () => $create()],
        'drafted' => [fn () => null, fn () => $draft()],
        'topped up' => [$draft, fn () => $service->draftForLowStock(Item::factory()->create(['reorder_point' => 5, 'preferred_supplier_id' => $lowItem->preferred_supplier_id])->id, $this->branch)],
        'finalized' => [function () use ($draft) {
            $order = $draft();
            $order->items()->update(['unit_cost' => 5]);

            return $order;
        }, fn ($order) => $service->finalize($order, $this->picker->employee)],
        'ready' => [$create, fn ($order) => $service->markReady($order)],
        'cancelled' => [$create, fn ($order) => $service->cancel($order)],
        'closed' => [function () use ($create) {
            $order = $create();
            $order->items()->update(['quantity_received' => 4]);

            return $order->fresh();
        }, fn ($order) => app(ReceivingService::class)->complete($order, null)],
    };
    $order = $setup();

    $changes = eventsOf(recordEvents(fn () => $act($order)), PurchaseOrderStatusChanged::class);

    expect($changes)->toHaveCount(1);
    expect($changes[0]->broadcastWith())->toMatchArray(['status' => $status, 'source' => $source, 'branch_id' => $this->branch]);
    expect(channelsOf($changes[0]))->toBe(["private-branch.{$this->branch}.purchasing"]);
})->with([
    ['created', 'open', 'manual'],
    ['drafted', 'draft', 'auto_low_stock'],
    ['topped up', 'draft', 'auto_low_stock'],
    ['finalized', 'open', 'auto_low_stock'],
    ['ready', 'ready_for_delivery', 'manual'],
    ['cancelled', 'cancelled', 'manual'],
    ['closed', 'closed', 'manual'],
]);

test('a shortage that rolls back the forward still announces the draft it left behind, and nothing else', function () {
    priceFor($this->client, $this->item, 100, $this->sales);
    $cof = portalOrder($this, $this->client, [$this->item->id => 500]);

    $events = recordEvents(fn () => rescue(fn () => $this->orders->forward($cof, $this->sales->employee), report: false));

    expect($events)->toHaveCount(1);
    expect($events[0])->toBeInstanceOf(PurchaseOrderStatusChanged::class);
    expect($events[0]->source)->toBe('auto_shortage');
});

test('accepting a shortfall announces the discrepancy and the order it closes', function () {
    $order = realtimePurchaseOrder($this);
    app(ReceivingService::class)->complete($order, null);
    $discrepancy = Discrepancy::sole();

    $events = recordEvents(fn () => app(DiscrepancyService::class)->resolve($discrepancy, $this->picker->employee, null, 'accepted'));

    expect(eventsOf($events, PurchaseOrderStatusChanged::class)[0]->status)->toBe('closed');
    expect(eventsOf($events, DiscrepancyChanged::class)[0]->broadcastWith())->toMatchArray(['discrepancy_id' => $discrepancy->id, 'resolved' => true]);
});

test('a discrepancy tells every branch its document involves', function () {
    $order = realtimePurchaseOrder($this);
    $cebu = makePurchasingUser('CEBU')->employee->branch_id;
    $transfer = TransferRequest::factory()->create(['requesting_branch_id' => $cebu, 'fulfilling_branch_id' => $this->branch, 'status' => 'shipped']);
    $record = fn ($document) => recordEvents(fn () => app(DiscrepancyService::class)->record($document, null, $this->item->id, 'over', 3, 'SECRET note'))[0];

    $logged = $record($order);
    expect(channelsOf($logged))->toBe(["private-branch.{$this->branch}.purchasing"]);
    expect($logged->broadcastWith())->toMatchArray(['reference_type' => 'purchase_order', 'reference_id' => $order->id, 'resolved' => false]);
    expect(channelsOf($record($transfer)))->toBe(["private-branch.{$cebu}.purchasing", "private-branch.{$this->branch}.purchasing"]);
});

test('payments tell Accounting, the branch and the client when created and approved', function () {
    $cof = ($this->picked)();
    $this->orders->markDelivered($cof);

    $created = recordEvents(fn () => $this->orders->confirmReceipt($cof->fresh()));
    $payment = Payment::sole();
    $approved = recordEvents(fn () => app(PaymentService::class)->approve($payment, ['method' => 'cash', 'date_received' => BusinessDate::todayString(), 'reference_note' => 'SECRET slip'], $this->sales->employee));

    foreach ([[$created, 'payment_due'], [$approved, 'paid']] as [$events, $status]) {
        $changes = eventsOf($events, PaymentStatusChanged::class);
        expect($changes)->toHaveCount(1);
        $change = $changes[0];
        expect($change->broadcastWith())->toMatchArray(['payment_id' => $payment->id, 'cof_id' => $cof->id, 'client_id' => $this->clientId, 'status' => $status]);
        expect(channelsOf($change))->toBe(['private-payments', "private-branch.{$this->branch}.orders"]);
        expect(eventsOf($events, PortalOrderChanged::class))->not->toBeEmpty();
    }
});

test('a logged message tells its branch', function () {
    $events = recordEvents(fn () => app(IncomingMessageService::class)->log(clientOf($this->client), 'viber', UploadedFile::fake()->create('po.pdf', 5, 'application/pdf'), null, 'SECRET note', $this->sales->employee));

    expect($events)->toHaveCount(1);
    expect(channelsOf($events[0]))->toBe(["private-branch.{$this->branch}.orders"]);
});

test('nothing is announced before the transaction commits, nor when it rolls back', function () {
    $cof = ($this->forwarded)();
    Event::fake(DOCUMENT_EVENTS);

    rescue(fn () => DB::transaction(function () use ($cof) {
        $this->orders->requestCancellation($cof);
        Event::assertNothingDispatched();
        throw new RuntimeException('rolled back');
    }), report: false);
    Event::assertNothingDispatched();

    DB::transaction(function () use ($cof) {
        $this->orders->requestCancellation($cof);
        Event::assertNothingDispatched();
    });
    Event::assertDispatchedTimes(ClientOrderFormStatusChanged::class, 1);
});

test('a delivery refused after the status changed announces nothing', function () {
    $cof = ($this->picked)();
    $late = BusinessDate::today()->addDays(3)->toDateString();

    expect(recordEvents(fn () => rescue(fn () => app(DeliveryService::class)->confirm($cof, ['delivery_date' => $late, 'received_by' => 'X'], $this->sales->employee, null), report: false)))->toBe([]);
    expect($cof->fresh()->order_status)->toBe('ready_for_delivery');
});

test('payloads carry exactly ids, status and flags', function () {
    $samples = [
        new ClientOrderFormStatusChanged(1, 2, 3, 'processing', false, false, false, 'now'),
        new PortalOrderChanged(1, 3, 'processing', false, 'now'),
        new TransferStatusChanged(1, 2, 3, 'pending', 'now'),
        new PurchaseOrderStatusChanged(1, 2, 'open', 'manual', 'now'),
        new PaymentStatusChanged(1, 2, 3, 4, 'paid', 'now'),
        new DiscrepancyChanged(1, 'purchase_order', 2, [3], false, 'now'),
        new IncomingMessageLogged(1, 2, 'now'),
    ];

    expect(array_map(fn ($event) => $event::class, $samples))->toEqualCanonicalizing(DOCUMENT_EVENTS);
    foreach ($samples as $event) {
        expect(array_keys($event->broadcastWith()))->toBe(PAYLOAD_KEYS[$event::class], $event::class);
        expect($event->broadcastAs())->toBe(class_basename($event));
    }
});

test('no broadcast carries a price, a note or anything else from the documents', function () {
    $sent = [];
    $broadcaster = Mockery::mock(Broadcaster::class);
    $broadcaster->shouldReceive('broadcast')->andReturnUsing(function ($channels, $event, $payload) use (&$sent) {
        $sent[] = json_encode([array_map('strval', $channels), $event, $payload]);
    });
    app(BroadcastManager::class)->extend('recording', fn () => $broadcaster);
    config(['broadcasting.default' => 'recording', 'broadcasting.connections.recording' => ['driver' => 'recording']]);

    $cof = portalOrder($this, $this->client, [$this->item->id => 7], 'SECRET client note');
    priceFor($this->client, $this->item, 987.65, $this->sales);
    $this->orders->update($cof, ['remarks' => 'SECRET remark', 'terms' => 'SECRET terms'], null);
    $this->orders->forward($cof->fresh(), $this->sales->employee);
    $this->orders->pick($cof->fresh(), ['item_id' => $this->item->id, 'quantity' => 3], $this->picker->employee, null);
    $this->orders->completePicking($cof->fresh(), null);
    $this->orders->holdDispatch($cof->fresh(), $this->sales->employee, 'SECRET hold');
    $this->orders->approveDispatch($cof->fresh(), $this->sales->employee, 'SECRET approval');
    realtimePurchaseOrder($this);

    $documents = array_filter($sent, fn (string $message) => ! str_contains($message, '.inventory'));
    expect(count($documents))->toBeGreaterThan(8);
    foreach ($documents as $message) {
        expect($message)->not->toContain('SECRET')->not->toContain('987.65')->not->toContain('total')->not->toContain('unit_cost')->not->toContain('quantity');
    }
    $toClient = array_filter($documents, fn (string $message) => str_contains($message, "client.{$this->clientId}.orders"));
    expect($toClient)->not->toBeEmpty();
    foreach ($toClient as $message) {
        expect($message)->not->toContain('dispatch_hold')->not->toContain('picking_completed')->not->toContain('branch');
    }
});

test('a broken broadcaster never fails the request or loses the change', function () {
    $broadcaster = Mockery::mock(Broadcaster::class);
    $broadcaster->shouldReceive('broadcast')->andThrow(new RuntimeException('Reverb is down'));
    app(BroadcastManager::class)->extend('broken', fn () => $broadcaster);
    config(['broadcasting.default' => 'broken', 'broadcasting.connections.broken' => ['driver' => 'broken'], 'queue.default' => 'sync']);

    $cof = portalOrder($this, $this->client, [$this->item->id => 5]);
    $this->actingAs($this->client, 'client')->postJson("/api/portal/orders/{$cof->id}/cancel")->assertOk();

    expect($cof->fresh()->order_status)->toBe('cancelled');
    $broadcaster->shouldHaveReceived('broadcast');

    priceFor($this->client, $this->item, 10, $this->sales);
    $second = portalOrder($this, $this->client, [$this->item->id => 5]);
    $this->actingAs($this->sales, 'staff')->postJson("/api/staff/client-order-forms/{$second->id}/forward")->assertOk();
    expect($second->fresh()->order_status)->toBe('processing');
});

test('broadcasts are queued, sent after commit and skip the tab that made the change', function () {
    request()->headers->set('X-Socket-ID', '123.456');

    foreach ([new ClientOrderFormStatusChanged(1, 2, 3, 'processing', false, false, false, 'now'), new StockLevelChanged(1, 2, 3, 4, 5)] as $event) {
        expect($event)->toBeInstanceOf(Illuminate\Contracts\Queue\ShouldQueue::class)
            ->toBeInstanceOf(Illuminate\Contracts\Events\ShouldDispatchAfterCommit::class)
            ->toBeInstanceOf(Illuminate\Contracts\Broadcasting\ShouldRescue::class);
    }
    expect((new ClientOrderFormStatusChanged(1, 2, 3, 'processing', false, false, false, 'now'))->socket)->toBe('123.456');
    expect((new PurchaseOrderStatusChanged(1, 2, 'open', 'manual', 'now'))->socket)->toBe('123.456');
    expect((new PurchaseOrderStatusChanged(1, 2, 'draft', 'auto_shortage', 'now'))->socket)->toBeNull();
});
