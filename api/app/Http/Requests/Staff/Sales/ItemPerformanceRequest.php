<?php

namespace App\Http\Requests\Staff\Sales;

use App\Services\SalesAnalyticsService;
use App\Support\BusinessPeriod;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ItemPerformanceRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'period' => ['nullable', Rule::in(BusinessPeriod::KEYS)],
            'sort' => ['nullable', Rule::in(SalesAnalyticsService::ITEM_SORTS)],
            'search' => ['nullable', 'string', 'max:255'],
        ];
    }

    public function period(): BusinessPeriod
    {
        return BusinessPeriod::named($this->validated('period') ?? BusinessPeriod::DEFAULT);
    }
}
