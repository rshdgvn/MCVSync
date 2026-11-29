<?php

namespace App\Http\Requests\Staff\Sales;

use App\Support\BusinessPeriod;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SalesOverviewRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'period' => ['nullable', Rule::in(BusinessPeriod::KEYS)],
        ];
    }

    public function period(): BusinessPeriod
    {
        return BusinessPeriod::named($this->validated('period') ?? BusinessPeriod::DEFAULT);
    }
}
