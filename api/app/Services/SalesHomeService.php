<?php

namespace App\Services;

use App\Models\ClientOrderForm;
use App\Models\IncomingClientMessage;
use App\Support\BusinessDate;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

class SalesHomeService
{
    public const PREVIEW_LIMIT = 5;

    public const STALE_MESSAGE_HOURS = 24;

    public const STALE_REVISION_DAYS = 3;

    private const BILLED_STATUSES = ['processing', 'ready_for_delivery', 'delivered', 'completed'];

    public function __construct(private readonly ClientOrderFormService $orders) {}

    /**
     * @return array{dispatch: array{count: int, rows: Collection}, stale_messages: array{count: int, rows: Collection}, awaiting_pricing: array{count: int, rows: Collection}, cancellation_requests: array{count: int, rows: Collection}, stale_revisions: array{count: int, rows: Collection}, this_week: array<string, mixed>}
     */
    public function summary(): array
    {
        return [
            'dispatch' => $this->preview($this->orders->dispatchQueue()),
            'stale_messages' => $this->preview($this->staleMessages()),
            'awaiting_pricing' => $this->preview($this->awaitingPricing()),
            'cancellation_requests' => $this->preview($this->ordersWithClient()->where('cancellation_requested', true)->orderBy('cancellation_requested_at')),
            'stale_revisions' => $this->preview($this->staleRevisions()),
            'this_week' => $this->thisWeek(),
        ];
    }

    /**
     * @return array{count: int, rows: Collection}
     */
    private function preview(Builder $query): array
    {
        return [
            'count' => (clone $query)->count(),
            'rows' => $query->orderBy($query->getModel()->qualifyColumn('id'))->limit(self::PREVIEW_LIMIT)->get(),
        ];
    }

    private function ordersWithClient(): Builder
    {
        return ClientOrderForm::query()->with(['client.user', 'branch']);
    }

    private function staleMessages(): Builder
    {
        return IncomingClientMessage::query()
            ->with(['client.user', 'loggedBy.user', 'convertedCof'])
            ->where('status', 'received')
            ->where('received_at', '<=', now()->subHours(self::STALE_MESSAGE_HOURS))
            ->orderBy('received_at');
    }

    private function awaitingPricing(): Builder
    {
        return $this->ordersWithClient()
            ->where('order_status', 'pending_approval')
            ->whereHas('items', fn (Builder $line) => $line->whereNotExists(fn (QueryBuilder $price) => $price
                ->select(DB::raw(1))
                ->from('client_item_prices')
                ->whereColumn('client_item_prices.client_id', 'client_order_forms.client_id')
                ->whereColumn('client_item_prices.item_id', 'client_order_form_items.item_id')))
            ->orderBy('created_at');
    }

    private function staleRevisions(): Builder
    {
        return $this->ordersWithClient()
            ->where('order_status', 'needs_revision')
            ->where('updated_at', '<=', now()->subDays(self::STALE_REVISION_DAYS))
            ->orderBy('updated_at');
    }

    /**
     * @return array{since: string, order_count: int, order_value: float, top_client: ?array{client_id: int, name: string, order_value: float}}
     */
    private function thisWeek(): array
    {
        $weekStart = BusinessDate::today()->startOfWeek(CarbonImmutable::MONDAY);
        $since = $weekStart->setTimezone(config('app.timezone'));
        $billed = fn () => ClientOrderForm::query()
            ->whereIn('client_order_forms.order_status', self::BILLED_STATUSES)
            ->where('client_order_forms.created_at', '>=', $since)
            ->join('client_order_form_items as line', 'line.client_order_form_id', '=', 'client_order_forms.id');

        $topClient = $billed()
            ->join('clients', 'clients.id', '=', 'client_order_forms.client_id')
            ->join('users', 'users.id', '=', 'clients.user_id')
            ->groupBy('clients.id', 'users.name')
            ->selectRaw('clients.id as client_id, users.name as client_name, COALESCE(SUM(line.total), 0) as order_value')
            ->orderByDesc('order_value')
            ->toBase()
            ->first();

        return [
            'since' => $weekStart->toDateString(),
            'order_count' => ClientOrderForm::query()->where('order_status', '!=', 'cancelled')->where('created_at', '>=', $since)->count(),
            'order_value' => round((float) $billed()->sum('line.total'), 2),
            'top_client' => $topClient === null ? null : [
                'client_id' => (int) $topClient->client_id,
                'name' => $topClient->client_name,
                'order_value' => round((float) $topClient->order_value, 2),
            ],
        ];
    }
}
