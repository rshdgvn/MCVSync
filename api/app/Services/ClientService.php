<?php

namespace App\Services;

use App\Models\Client;
use App\Models\ClientOrderForm;
use App\Models\Employee;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class ClientService
{
    private const RELATIONS = ['user', 'zone', 'branch'];

    public const LIFETIME_VALUE_STATUSES = ['delivered', 'completed'];

    private const TOP_ITEMS_LIMIT = 5;

    private const PATTERN_ORDERS = 20;

    private const PATTERN_MIN_ORDERS = 4;

    private const LARGE_ORDER_RATIO = 2;

    private const SMALL_ORDER_RATIO = 0.5;

    public function __construct(private readonly AccountProvisioningService $provisioning) {}

    public function visibleQuery(): Builder
    {
        return Client::query()
            ->with(self::RELATIONS)
            ->when(app()->bound('currentBranchId'), fn (Builder $query) => $query->where('branch_id', app('currentBranchId')));
    }

    /**
     * @param  array{search?: string, zone_id?: int, client_type?: string}  $filters
     */
    public function listQuery(array $filters): Builder
    {
        return $this->visibleQuery()
            ->when($filters['search'] ?? null, function (Builder $query, string $search) {
                $pattern = '%'.$search.'%';
                $query->whereHas('user', fn (Builder $user) => $user->whereLike('name', $pattern)->orWhereLike('email', $pattern));
            })
            ->when($filters['zone_id'] ?? null, fn (Builder $query, int $zoneId) => $query->where('zone_id', $zoneId))
            ->when($filters['client_type'] ?? null, fn (Builder $query, string $type) => $query->where('client_type', $type))
            ->withCount(['clientOrderForms as orders_count' => fn (Builder $orders) => $orders->where('order_status', '!=', 'cancelled')])
            ->withMax(['clientOrderForms as last_order_at' => fn (Builder $orders) => $orders->where('order_status', '!=', 'cancelled')], 'created_at')
            ->orderBy('id');
    }

    public function create(array $data, Employee $createdBy): Client
    {
        $client = $this->provisioning->createClient(
            ['name' => $data['name'], 'email' => $data['email'], 'password' => $data['password']],
            [
                'address' => $data['address'],
                'contact' => $data['contact'],
                'zone_id' => $data['zone_id'],
                'client_type' => $data['client_type'],
                'branch_id' => $data['branch_id'] ?? $createdBy->branch_id,
            ],
        );

        return $client->load(self::RELATIONS);
    }

    public function update(Client $client, array $data): Client
    {
        return DB::transaction(function () use ($client, $data) {
            if (array_key_exists('name', $data)) {
                $client->user->update(['name' => $data['name']]);
            }

            $client->update(collect($data)->only(['address', 'contact', 'zone_id', 'client_type', 'branch_id'])->all());

            return $client->load(self::RELATIONS);
        });
    }

    /**
     * @return array{top_items: array<int, array{item_id: int, name: string, sku: string, order_count: int, total_quantity: int}>, order_count: int, lifetime_value: float, average_order_interval_days: ?float, days_since_last_order: ?int, last_order_at: ?string, overdue_ratio: ?float, order_pattern: array{average_value: ?float, orders: array<int, array<string, mixed>>}}
     */
    public function insights(Client $client): array
    {
        $orders = ClientOrderForm::query()
            ->where('client_id', $client->id)
            ->where('order_status', '!=', 'cancelled')
            ->orderBy('created_at')
            ->pluck('created_at')
            ->map(fn ($createdAt) => CarbonImmutable::parse($createdAt));

        $intervals = $orders->sliding(2)->map(fn ($pair) => $pair->first()->diffInDays($pair->last()));
        $average = $intervals->isEmpty() ? null : round((float) $intervals->avg(), 1);
        $daysSinceLast = $orders->isEmpty() ? null : (int) $orders->last()->diffInDays(CarbonImmutable::now());

        return [
            'top_items' => $this->topItems($client),
            'order_count' => $orders->count(),
            'lifetime_value' => $this->lifetimeValue($client),
            'average_order_interval_days' => $average,
            'days_since_last_order' => $daysSinceLast,
            'last_order_at' => $orders->last()?->toIso8601String(),
            'order_pattern' => $this->orderPattern($client),
            'overdue_ratio' => $average && $daysSinceLast !== null ? round($daysSinceLast / $average, 2) : null,
        ];
    }

    /**
     * @return array{average_value: ?float, orders: array<int, array{cof_id: int, cof_number: string, ordered_at: string, order_value: float, size: string}>}
     */
    private function orderPattern(Client $client): array
    {
        $recent = ClientOrderForm::query()
            ->where('client_order_forms.client_id', $client->id)
            ->whereIn('client_order_forms.order_status', ClientOrderForm::BILLED_STATUSES)
            ->join('client_order_form_items as line', 'line.client_order_form_id', '=', 'client_order_forms.id')
            ->groupBy('client_order_forms.id', 'client_order_forms.cof_number', 'client_order_forms.created_at')
            ->selectRaw('client_order_forms.id as cof_id, client_order_forms.cof_number, client_order_forms.created_at as ordered_at, SUM(line.total) as order_value')
            ->orderByDesc('client_order_forms.created_at')
            ->orderByDesc('client_order_forms.id')
            ->limit(self::PATTERN_ORDERS)
            ->toBase();

        $averaged = DB::query()
            ->fromSub($recent, 'recent_orders')
            ->selectRaw('recent_orders.*, AVG(order_value) OVER () as average_value, COUNT(*) OVER () as compared_orders');

        $rows = DB::query()
            ->fromSub($averaged, 'averaged_orders')
            ->selectRaw(
                "averaged_orders.*, CASE WHEN compared_orders < ? THEN 'usual' WHEN order_value >= average_value * ? THEN 'large' WHEN order_value <= average_value * ? THEN 'small' ELSE 'usual' END as size",
                [self::PATTERN_MIN_ORDERS, self::LARGE_ORDER_RATIO, self::SMALL_ORDER_RATIO],
            )
            ->orderBy('ordered_at')
            ->orderBy('cof_id')
            ->get();

        return [
            'average_value' => $rows->isEmpty() ? null : round((float) $rows->first()->average_value, 2),
            'orders' => $rows->map(fn ($row) => [
                'cof_id' => (int) $row->cof_id,
                'cof_number' => $row->cof_number,
                'ordered_at' => CarbonImmutable::parse($row->ordered_at, config('app.timezone'))->toIso8601String(),
                'order_value' => round((float) $row->order_value, 2),
                'size' => $row->size,
            ])->all(),
        ];
    }

    private function lifetimeValue(Client $client): float
    {
        return round((float) ClientOrderForm::query()
            ->where('client_order_forms.client_id', $client->id)
            ->whereIn('client_order_forms.order_status', self::LIFETIME_VALUE_STATUSES)
            ->join('client_order_form_items as line', 'line.client_order_form_id', '=', 'client_order_forms.id')
            ->sum('line.total'), 2);
    }

    private function topItems(Client $client): array
    {
        return DB::table('client_order_form_items as line')
            ->join('client_order_forms as cof', 'cof.id', '=', 'line.client_order_form_id')
            ->join('items', 'items.id', '=', 'line.item_id')
            ->where('cof.client_id', $client->id)
            ->where('cof.order_status', '!=', 'cancelled')
            ->when(app()->bound('currentBranchId'), fn ($query) => $query->where('cof.branch_id', app('currentBranchId')))
            ->groupBy('items.id', 'items.name', 'items.sku')
            ->selectRaw('items.id as item_id, items.name, items.sku, COUNT(DISTINCT cof.id) as order_count, SUM(line.quantity) as total_quantity')
            ->orderByDesc('order_count')
            ->orderByDesc('total_quantity')
            ->limit(self::TOP_ITEMS_LIMIT)
            ->get()
            ->map(fn ($row) => [
                'item_id' => (int) $row->item_id,
                'name' => $row->name,
                'sku' => $row->sku,
                'order_count' => (int) $row->order_count,
                'total_quantity' => (int) $row->total_quantity,
            ])
            ->all();
    }
}
