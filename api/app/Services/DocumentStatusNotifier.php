<?php

namespace App\Services;

use App\Contracts\DiscrepancyDocument;
use App\Contracts\ReceivableDocument;
use App\Events\ClientOrderFormStatusChanged;
use App\Events\DiscrepancyChanged;
use App\Events\IncomingMessageLogged;
use App\Events\PaymentStatusChanged;
use App\Events\PortalOrderChanged;
use App\Events\PurchaseOrderStatusChanged;
use App\Events\TransferStatusChanged;
use App\Models\ClientOrderForm;
use App\Models\Discrepancy;
use App\Models\IncomingClientMessage;
use App\Models\Payment;
use App\Models\PurchaseOrder;
use App\Models\TransferRequest;

class DocumentStatusNotifier
{
    public function orderChanged(ClientOrderForm $cof): void
    {
        $this->orderChangedInternally($cof);
        $this->portalOrderChanged($cof);
    }

    public function orderChangedInternally(ClientOrderForm $cof): void
    {
        ClientOrderFormStatusChanged::dispatch(
            $cof->id,
            $cof->branch_id,
            $cof->client_id,
            $cof->order_status,
            (bool) $cof->cancellation_requested,
            $cof->dispatch_held_at !== null,
            $cof->picking_completed_at !== null,
            $this->changedAt(),
        );
    }

    public function transferChanged(TransferRequest $transfer): void
    {
        TransferStatusChanged::dispatch(
            $transfer->id,
            $transfer->requesting_branch_id,
            $transfer->fulfilling_branch_id,
            $transfer->status,
            $this->changedAt(),
        );
    }

    public function purchaseOrderChanged(PurchaseOrder $purchaseOrder): void
    {
        PurchaseOrderStatusChanged::dispatch(
            $purchaseOrder->id,
            $purchaseOrder->branch_id,
            $purchaseOrder->status,
            $purchaseOrder->source,
            $this->changedAt(),
        );
    }

    public function receivableChanged(ReceivableDocument $document): void
    {
        match (true) {
            $document instanceof TransferRequest => $this->transferChanged($document),
            $document instanceof PurchaseOrder => $this->purchaseOrderChanged($document),
        };
    }

    public function paymentChanged(Payment $payment): void
    {
        $cof = $payment->reference_type === (new ClientOrderForm)->getMorphClass()
            ? ClientOrderForm::query()->withoutGlobalScopes()->find($payment->reference_id)
            : null;

        PaymentStatusChanged::dispatch($payment->id, $cof?->id, $cof?->branch_id, $cof?->client_id, $payment->status, $this->changedAt());

        if ($cof !== null) {
            $this->portalOrderChanged($cof);
        }
    }

    public function discrepancyChanged(Discrepancy $discrepancy, DiscrepancyDocument $document): void
    {
        DiscrepancyChanged::dispatch(
            $discrepancy->id,
            $discrepancy->reference_type,
            $discrepancy->reference_id,
            $document->branchIds(),
            (bool) $discrepancy->resolved,
            $this->changedAt(),
        );
    }

    public function messageLogged(IncomingClientMessage $message): void
    {
        IncomingMessageLogged::dispatch($message->id, $message->branch_id, $this->changedAt());
    }

    private function portalOrderChanged(ClientOrderForm $cof): void
    {
        PortalOrderChanged::dispatch($cof->id, $cof->client_id, $cof->order_status, (bool) $cof->cancellation_requested, $this->changedAt());
    }

    private function changedAt(): string
    {
        return now()->toIso8601String();
    }
}
