<?php

namespace App\Http\Requests\Portal;

use App\Http\Requests\Concerns\ValidatesOrderLines;
use App\Support\BusinessDate;
use Illuminate\Foundation\Http\FormRequest;

class SubmitOrderRequest extends FormRequest
{
    use ValidatesOrderLines;

    public function rules(): array
    {
        return [
            'notes' => ['nullable', 'string', 'max:2000'],
            'request_delivery_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:'.BusinessDate::todayString()],
            'client_po_number' => ['nullable', 'string', 'max:100'],
            ...$this->orderLineRules(false),
        ];
    }

    /**
     * @return array{request_delivery_date: ?string, client_po_number: ?string}
     */
    public function clientRequest(): array
    {
        return [
            'request_delivery_date' => $this->validated('request_delivery_date'),
            'client_po_number' => $this->validated('client_po_number'),
        ];
    }

    public function messages(): array
    {
        return [
            'request_delivery_date.after_or_equal' => 'Choose today or a later delivery date.',
            ...$this->orderLineMessages(),
        ];
    }
}
