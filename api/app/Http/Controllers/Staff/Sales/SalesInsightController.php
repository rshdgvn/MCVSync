<?php

namespace App\Http\Controllers\Staff\Sales;

use App\Http\Controllers\Controller;
use App\Http\Requests\Staff\Sales\ClientInsightsRequest;
use App\Http\Requests\Staff\Sales\ItemPerformanceRequest;
use App\Http\Requests\Staff\Sales\SalesOverviewRequest;
use App\Http\Resources\ClientOrderFormResource;
use App\Http\Resources\IncomingClientMessageResource;
use App\Http\Resources\SalesExpiryAlertResource;
use App\Http\Resources\SalesItemResource;
use App\Models\Client;
use App\Models\ClientOrderForm;
use App\Services\AlertService;
use App\Services\ItemCatalogService;
use App\Services\SalesAnalyticsService;
use App\Services\SalesHomeService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SalesInsightController extends Controller
{
    public function expiryAlerts(Request $request, AlertService $alerts)
    {
        $this->authorize('viewAny', ClientOrderForm::class);

        return SalesExpiryAlertResource::collection(
            $request->boolean('suggested')
                ? $alerts->discountableItemsByBranch($this->currentBranchId(), $this->perPage($request))
                : $alerts->expiringItemsByBranch($this->currentBranchId(), $this->perPage($request)),
        );
    }

    public function items(Request $request, ItemCatalogService $catalog)
    {
        $this->authorize('create', ClientOrderForm::class);

        return SalesItemResource::collection(
            $catalog->activeItemsQuery($request->filled('search') ? (string) $request->string('search') : null, null)
                ->paginate($this->perPage($request)),
        );
    }

    public function home(Request $request, SalesHomeService $home)
    {
        $this->authorize('viewAny', ClientOrderForm::class);

        $summary = $home->summary();
        $orders = fn (array $section) => [
            'count' => $section['count'],
            'data' => ClientOrderFormResource::collection($section['rows'])->resolve($request),
        ];

        return response()->json([
            'dispatch' => $orders($summary['dispatch']),
            'stale_messages' => [
                'count' => $summary['stale_messages']['count'],
                'data' => IncomingClientMessageResource::collection($summary['stale_messages']['rows'])->resolve($request),
            ],
            'awaiting_pricing' => $orders($summary['awaiting_pricing']),
            'cancellation_requests' => $orders($summary['cancellation_requests']),
            'stale_revisions' => $orders($summary['stale_revisions']),
            'this_week' => $summary['this_week'],
            'thresholds' => [
                'stale_message_hours' => SalesHomeService::STALE_MESSAGE_HOURS,
                'stale_revision_days' => SalesHomeService::STALE_REVISION_DAYS,
            ],
        ]);
    }

    public function analytics(SalesOverviewRequest $request, SalesAnalyticsService $analytics)
    {
        $this->authorize('viewAny', ClientOrderForm::class);

        return response()->json($analytics->overview($request->period()));
    }

    public function clientInsights(ClientInsightsRequest $request, SalesAnalyticsService $analytics)
    {
        $this->authorize('viewAny', Client::class);
        $this->authorize('viewAny', ClientOrderForm::class);

        return JsonResource::collection($analytics->clientInsights(
            $request->validated('search'),
            $request->validated('sort') ?? 'value',
            $this->perPage($request),
        ));
    }

    public function itemPerformance(ItemPerformanceRequest $request, SalesAnalyticsService $analytics)
    {
        $this->authorize('viewAny', ClientOrderForm::class);

        return JsonResource::collection($analytics->itemPerformance(
            $request->period(),
            $request->validated('search'),
            $request->validated('sort') ?? 'best',
            $this->perPage($request),
        ));
    }
}
