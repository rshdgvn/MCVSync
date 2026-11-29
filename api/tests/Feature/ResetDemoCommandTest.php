<?php

use App\Models\IncomingClientMessage;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Spatie\Permission\PermissionRegistrar;

function onScratchSqlite(Closure $work): void
{
    $file = tempnam(sys_get_temp_dir(), 'mcvsync-reset-demo');
    $default = config('database.default');
    config(['database.connections.reset_demo' => [...config('database.connections.sqlite'), 'url' => null, 'database' => $file], 'database.default' => 'reset_demo']);

    try {
        $work();
    } finally {
        config(['database.default' => $default]);
        DB::purge('reset_demo');
        unlink($file);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }
}

beforeEach(function () {
    Storage::fake('local');
    config(['services.demo_data' => true, 'services.seed_user_password' => 'staging-password']);
});

test('the demo reset refuses any connection other than SQLite, even with DEMO_DATA on', function (string $driver) {
    $users = User::factory()->count(2)->create();
    $default = config('database.default');
    Storage::disk('local')->put('incoming-messages/real.pdf', 'kept');
    config(['database.connections.not_sqlite' => [...config("database.connections.{$driver}"), 'host' => '127.0.0.1', 'port' => 1], 'database.default' => 'not_sqlite']);

    try {
        $this->artisan('app:reset-demo')->expectsOutputToContain("the database connection is {$driver}, not sqlite")->assertFailed();
    } finally {
        config(['database.default' => $default]);
        DB::purge('not_sqlite');
    }

    expect(User::query()->whereKey($users->modelKeys())->count())->toBe(2);
    Storage::disk('local')->assertExists('incoming-messages/real.pdf');
})->with(['pgsql', 'mysql']);

test('the demo reset refuses SQLite without DEMO_DATA and leaves files alone', function () {
    config(['services.demo_data' => false]);
    Storage::disk('local')->put('incoming-messages/real.pdf', 'kept');

    onScratchSqlite(fn () => $this->artisan('app:reset-demo')->expectsOutputToContain('DEMO_DATA is not true')->assertFailed());

    Storage::disk('local')->assertExists('incoming-messages/real.pdf');
});

test('the demo reset replaces only the attachments its previous run created', function () {
    $disk = Storage::disk('local');
    $disk->put('incoming-messages/uploaded-by-a-person.pdf', 'kept');

    onScratchSqlite(function () use ($disk) {
        $this->artisan('app:reset-demo')->assertSuccessful();
        $first = IncomingClientMessage::query()->pluck('attachment_path');
        expect($first)->not->toBeEmpty();

        $this->artisan('app:reset-demo')->expectsOutputToContain("Removed {$first->count()} attachments")->assertSuccessful();
        $second = IncomingClientMessage::query()->pluck('attachment_path');

        $first->each(fn (string $path) => $disk->assertMissing($path));
        $second->each(fn (string $path) => $disk->assertExists($path));
        expect($disk->files('incoming-messages'))->toHaveCount($second->count() + 1);
    });

    $disk->assertExists('incoming-messages/uploaded-by-a-person.pdf');
});

test('a reset of one demo database leaves another database\'s attachments alone', function () {
    $disk = Storage::disk('local');
    $first = null;
    onScratchSqlite(function () use (&$first) {
        $this->artisan('app:reset-demo')->assertSuccessful();
        $first = IncomingClientMessage::query()->pluck('attachment_path');
    });

    onScratchSqlite(fn () => $this->artisan('app:reset-demo')->assertSuccessful());

    $first->each(fn (string $path) => $disk->assertExists($path));
});

test('a tampered or unreadable record can never delete files outside the attachments folder', function (string $record) {
    $disk = Storage::disk('local');
    $disk->put('secret.txt', 'kept');
    $disk->put('incoming-messages/nested/deep.pdf', 'kept');

    onScratchSqlite(function () use ($disk, $record) {
        $disk->put('demo-reset/'.sha1((string) DB::connection()->getDatabaseName()).'.json', $record);
        $this->artisan('app:reset-demo')->assertSuccessful();
    });

    $disk->assertExists('secret.txt');
    $disk->assertExists('incoming-messages/nested/deep.pdf');
})->with([
    'paths elsewhere' => ['["secret.txt", "incoming-messages/../secret.txt", "incoming-messages/nested/deep.pdf", "incoming-messages", 5]'],
    'broken json' => ['{not json'],
]);
