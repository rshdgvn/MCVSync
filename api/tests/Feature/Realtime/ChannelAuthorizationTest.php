<?php

use App\Models\User;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Testing\TestResponse;

const STAFF_AUTH = '/api/broadcasting/auth';
const PORTAL_AUTH = '/api/portal/broadcasting/auth';

beforeEach(function () {
    config([
        'broadcasting.default' => 'reverb',
        'broadcasting.connections.reverb.key' => 'test-key',
        'broadcasting.connections.reverb.secret' => 'test-secret',
        'broadcasting.connections.reverb.app_id' => 'test-app',
        'broadcasting.connections.reverb.options.host' => 'localhost',
    ]);
    app(BroadcastManager::class)->forgetDrivers();
    require base_path('routes/channels.php');

    grantSalesPermissions();
    grantRolePermission('cof.view', ['sales', 'accounting', 'admin', 'super_admin']);
    grantRolePermission('logistics.view', ['logistics', 'admin', 'super_admin']);
    $this->apalit = testBranch('APALIT')->id;
    $this->cebu = testBranch('CEBU')->id;
    $this->staff = fn (string $role, string $branch = 'APALIT'): User => assignStaffRole(makeStaffUser([], $branch), $role);
    $this->subscribe = fn (User $user, string $guard, string $endpoint, string $channel): TestResponse => $this->actingAs($user, $guard)
        ->postJson($endpoint, ['socket_id' => '123.456', 'channel_name' => "private-{$channel}"]);
});

test('staff join their own branch\'s channels by what they may see', function (string $role, bool $orders, bool $purchasing, bool $payments) {
    $user = ($this->staff)($role);
    $may = fn (string $channel) => ($this->subscribe)($user, 'staff', STAFF_AUTH, $channel)->status() === 200;

    expect($may("branch.{$this->apalit}.orders"))->toBe($orders);
    expect($may("branch.{$this->apalit}.purchasing"))->toBe($purchasing);
    expect($may('payments'))->toBe($payments);
})->with([
    ['sales', true, false, false],
    ['purchasing', true, true, false],
    ['accounting', true, false, true],
    ['logistics', true, false, false],
    ['admin', true, true, true],
    ['super_admin', true, true, true],
]);

test('a branch role is refused another branch\'s channels', function (string $role) {
    $user = ($this->staff)($role);

    foreach (['orders', 'purchasing', 'inventory'] as $channel) {
        ($this->subscribe)($user, 'staff', STAFF_AUTH, "branch.{$this->cebu}.{$channel}")->assertForbidden();
    }
})->with(['sales', 'purchasing', 'accounting', 'logistics']);

test('Admin and Super Admin join any branch', function (string $role) {
    $user = ($this->staff)($role);

    foreach (['orders', 'purchasing', 'inventory'] as $channel) {
        ($this->subscribe)($user, 'staff', STAFF_AUTH, "branch.{$this->cebu}.{$channel}")->assertOk()->assertJsonStructure(['auth']);
    }
})->with(['admin', 'super_admin']);

test('staff without any order permission are refused the orders channel', function () {
    $user = makeStaffUser([], 'APALIT');

    ($this->subscribe)($user, 'staff', STAFF_AUTH, "branch.{$this->apalit}.orders")->assertForbidden();
    ($this->subscribe)($user, 'staff', STAFF_AUTH, 'payments')->assertForbidden();
});

test('a client joins only its own channel', function () {
    $mine = makeClientUser();
    $other = makeClientUser();

    ($this->subscribe)($mine, 'client', PORTAL_AUTH, 'client.'.clientOf($mine)->id.'.orders')->assertOk()->assertJsonStructure(['auth']);
    ($this->subscribe)($mine, 'client', PORTAL_AUTH, 'client.'.clientOf($other)->id.'.orders')->assertForbidden();
});

test('a client is refused every staff channel', function (string $channel) {
    $client = makeClientUser();

    ($this->subscribe)($client, 'client', PORTAL_AUTH, str_replace('{branch}', (string) $this->apalit, $channel))->assertForbidden();
    ($this->subscribe)($client, 'client', STAFF_AUTH, str_replace('{branch}', (string) $this->apalit, $channel))->assertUnauthorized();
})->with(['branch.{branch}.orders', 'branch.{branch}.purchasing', 'branch.{branch}.inventory', 'payments']);

test('staff, even a Super Admin, are refused the client channel', function (string $role) {
    $user = ($this->staff)($role);
    $channel = 'client.'.clientOf(makeClientUser())->id.'.orders';

    ($this->subscribe)($user, 'staff', STAFF_AUTH, $channel)->assertForbidden();
    ($this->subscribe)($user, 'staff', PORTAL_AUTH, $channel)->assertUnauthorized();
})->with(['sales', 'admin', 'super_admin']);

test('deactivated accounts and guests are refused', function () {
    $client = makeClientUser();
    $channel = 'client.'.clientOf($client)->id.'.orders';
    $this->postJson(PORTAL_AUTH, ['socket_id' => '123.456', 'channel_name' => "private-{$channel}"])->assertUnauthorized();
    $this->postJson(STAFF_AUTH, ['socket_id' => '123.456', 'channel_name' => 'private-payments'])->assertUnauthorized();

    $client->update(['is_active' => false]);
    ($this->subscribe)($client->fresh(), 'client', PORTAL_AUTH, $channel)->assertForbidden();
    $sales = ($this->staff)('sales');
    $sales->update(['is_active' => false]);
    ($this->subscribe)($sales->fresh(), 'staff', STAFF_AUTH, "branch.{$this->apalit}.orders")->assertForbidden();
});

test('an unknown channel is refused', function () {
    ($this->subscribe)(($this->staff)('super_admin'), 'staff', STAFF_AUTH, 'everything')->assertForbidden();
});

test('the portal profile gives the client id its channel is named after', function () {
    $client = makeClientUser();

    $this->actingAs($client, 'client')->getJson('/api/portal/auth/me')->assertOk()->assertJsonPath('client_id', clientOf($client)->id);
});
