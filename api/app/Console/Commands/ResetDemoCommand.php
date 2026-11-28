<?php

namespace App\Console\Commands;

use App\Support\DemoAttachments;
use Database\Seeders\DemoDataSeeder;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

#[Signature('app:reset-demo')]
#[Description('Wipe the SQLite database and rebuild it with demo data for testers. Only runs on SQLite when DEMO_DATA=true.')]
class ResetDemoCommand extends Command
{
    public function handle(DemoAttachments $attachments): int
    {
        if (! config('services.demo_data')) {
            $this->error('Refusing to reset: DEMO_DATA is not true. This command wipes every table.');

            return self::FAILURE;
        }

        $driver = DB::connection()->getDriverName();

        if ($driver !== 'sqlite') {
            $this->error("Refusing to reset: the database connection is {$driver}, not sqlite. This command wipes every table.");

            return self::FAILURE;
        }

        if (! $this->step('migrate:fresh')) {
            return self::FAILURE;
        }

        $removed = $attachments->clear();
        $this->info("Removed {$removed} attachments from the previous demo reset.");

        try {
            if (! $this->step('db:seed') || ! $this->step('db:seed', ['--class' => DemoDataSeeder::class])) {
                return self::FAILURE;
            }
        } finally {
            $attachments->record();
        }

        $this->info('Demo data is ready.');

        return self::SUCCESS;
    }

    private function step(string $command, array $arguments = []): bool
    {
        if ($this->call($command, [...$arguments, '--force' => true]) === self::SUCCESS) {
            return true;
        }

        $this->error("Demo reset stopped: {$command} failed.");

        return false;
    }
}
