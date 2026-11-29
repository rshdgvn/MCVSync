<?php

namespace App\Support;

use Carbon\CarbonImmutable;

final class BusinessPeriod
{
    public const KEYS = ['this_month', 'last_30', 'last_90'];

    public const DEFAULT = 'this_month';

    private const ROLLING_DAYS = ['last_30' => 30, 'last_90' => 90];

    private function __construct(
        public readonly string $key,
        public readonly CarbonImmutable $from,
        public readonly CarbonImmutable $until,
        public readonly CarbonImmutable $previousFrom,
        public readonly CarbonImmutable $previousUntil,
    ) {}

    public static function named(string $key): self
    {
        $tomorrow = BusinessDate::today()->addDay();

        if ($key === 'this_month') {
            $from = BusinessDate::today()->startOfMonth();
            $previousFrom = $from->subMonthNoOverflow();
            $previousUntil = $previousFrom->addDays((int) $from->diffInDays($tomorrow))->min($from);

            return new self($key, $from, $tomorrow, $previousFrom, $previousUntil);
        }

        $days = self::ROLLING_DAYS[$key];
        $from = $tomorrow->subDays($days);

        return new self($key, $from, $tomorrow, $from->subDays($days), $from);
    }

    public static function stored(CarbonImmutable $moment): string
    {
        return $moment->setTimezone(config('app.timezone'))->toDateTimeString();
    }

    /**
     * @return array{0: string, 1: string}
     */
    public function current(): array
    {
        return [self::stored($this->from), self::stored($this->until)];
    }

    /**
     * @return array{0: string, 1: string}
     */
    public function previous(): array
    {
        return [self::stored($this->previousFrom), self::stored($this->previousUntil)];
    }

    /**
     * @return array{key: string, from: string, to: string, previous_from: string, previous_to: string}
     */
    public function describe(): array
    {
        return [
            'key' => $this->key,
            'from' => $this->from->toDateString(),
            'to' => $this->until->subDay()->toDateString(),
            'previous_from' => $this->previousFrom->toDateString(),
            'previous_to' => $this->previousUntil->subDay()->toDateString(),
        ];
    }
}
