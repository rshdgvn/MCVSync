<?php

namespace App\Http\Requests\Staff\Sales;

use App\Services\SalesAnalyticsService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ClientInsightsRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'sort' => ['nullable', Rule::in(SalesAnalyticsService::CLIENT_SORTS)],
            'search' => ['nullable', 'string', 'max:255'],
        ];
    }
}
