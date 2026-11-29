<?php

namespace App\Support;

final class ExpiryDiscount
{
    public static function suggestedPercent(int $daysRemaining): ?int
    {
        if ($daysRemaining < 0) {
            return null;
        }

        foreach (self::tiers() as $withinDays => $percent) {
            if ($daysRemaining <= $withinDays) {
                return $percent;
            }
        }

        return null;
    }

    public static function longestWindow(): int
    {
        return (int) (array_key_last(self::tiers()) ?? -1);
    }

    /**
     * @return array<int, int>
     */
    private static function tiers(): array
    {
        $tiers = config('mcvsync.expiry_discount_tiers');
        ksort($tiers);

        return $tiers;
    }
}
