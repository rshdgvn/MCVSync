<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;

final class SqlDuration
{
    public static function secondsBetween(string $start, string $end): string
    {
        return match (DB::connection()->getDriverName()) {
            'pgsql' => "EXTRACT(EPOCH FROM (CAST({$end} AS timestamp) - CAST({$start} AS timestamp)))",
            default => "((julianday({$end}) - julianday({$start})) * 86400)",
        };
    }
}
