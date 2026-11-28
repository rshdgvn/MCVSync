<?php

namespace App\Support;

use App\Models\IncomingClientMessage;
use App\Services\IncomingMessageService;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class DemoAttachments
{
    private const MANIFEST_DIRECTORY = 'demo-reset';

    public function record(): void
    {
        $paths = IncomingClientMessage::query()->withoutGlobalScopes()->pluck('attachment_path')->all();

        $this->disk()->put($this->manifest(), json_encode($paths, JSON_THROW_ON_ERROR));
    }

    public function clear(): int
    {
        $owned = array_filter(
            $this->recorded(),
            fn (mixed $path) => is_string($path) && $path === IncomingMessageService::DIRECTORY.'/'.basename($path),
        );
        $existing = array_filter($owned, fn (string $path) => $this->disk()->exists($path));

        $this->disk()->delete([...$existing, $this->manifest()]);

        return count($existing);
    }

    private function recorded(): array
    {
        $paths = json_decode($this->disk()->get($this->manifest()) ?? '[]', true);

        return is_array($paths) ? $paths : [];
    }

    private function manifest(): string
    {
        return self::MANIFEST_DIRECTORY.'/'.sha1((string) DB::connection()->getDatabaseName()).'.json';
    }

    private function disk(): Filesystem
    {
        return Storage::disk(IncomingMessageService::DISK);
    }
}
