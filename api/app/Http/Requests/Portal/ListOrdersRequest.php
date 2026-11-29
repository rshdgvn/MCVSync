<?php

namespace App\Http\Requests\Portal;

use App\Models\ClientOrderForm;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ListOrdersRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'status' => ['nullable', Rule::in(ClientOrderForm::STATUSES)],
        ];
    }
}
