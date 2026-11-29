<?php

namespace App\Contracts;

use Illuminate\Database\Eloquent\Relations\MorphMany;

interface DiscrepancyDocument
{
    public function getMorphClass();

    public function getKey();

    public function newQueryWithoutScopes();

    public function discrepancies(): MorphMany;

    public function involvesBranch(int $branchId): bool;

    /**
     * @return array<int, int>
     */
    public function branchIds(): array;

    public function documentNumber(): string;
}
