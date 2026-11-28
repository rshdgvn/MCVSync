import { useState } from "react";
import { CircleCheck } from "lucide-react";
import { FormError } from "@/components/FormError";
import { FormField, fieldA11yProps } from "@/components/FormField";
import { LoadingButton } from "@/components/LoadingButton";
import { ResponsiveDialog } from "@/components/ResponsiveDialog";
import { SubmitForm } from "@/components/SubmitForm";
import { deliveryDateError, isAlreadyDelivered } from "@/components/logistics/deliveryRules";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfirmDeliveryMutation } from "@/hooks/useLogistics";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { getFieldErrors, getGeneralError } from "@/lib/errors";
import { formatMoney, toBusinessDate } from "@/lib/format";
import { toast } from "@/stores/toast.store";
import type { ReadyOrder } from "@/types/logistics";

const FIELDS = ["delivery_date", "received_by", "notes"] as const;
const NAME_MAX_LENGTH = 255;
const NOTES_MAX_LENGTH = 2000;
const OFFLINE_MESSAGE = "You're offline. Keep this open and confirm once you're connected.";

interface ConfirmDeliveryDialogProps {
  order: ReadyOrder;
  onClose: () => void;
}

export function ConfirmDeliveryDialog({ order, onClose }: ConfirmDeliveryDialogProps) {
  const mutation = useConfirmDeliveryMutation(order.id);
  const isOnline = useOnlineStatus();
  const today = toBusinessDate(new Date());
  const [deliveryDate, setDeliveryDate] = useState(today);
  const [receivedBy, setReceivedBy] = useState("");
  const [notes, setNotes] = useState("");
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const fieldErrors: Record<string, string> = { ...getFieldErrors(mutation.error), ...clientErrors };
  const title = `Confirm Delivery of ${order.cof_number}`;

  function clearError(field: (typeof FIELDS)[number]) {
    setClientErrors((current) => ({ ...current, [field]: "" }));
  }

  function handleSubmit() {
    const errors: Record<string, string> = {};
    const dateError = deliveryDateError(deliveryDate, today, order.ready_for_delivery_at);
    if (dateError) {
      errors.delivery_date = dateError;
    }
    if (!receivedBy.trim()) {
      errors.received_by = "Enter the name of the person who received the order.";
    }
    setClientErrors(errors);
    if (Object.keys(errors).length > 0 || !isOnline) {
      return;
    }
    return mutation.mutateAsync(
      { delivery_date: deliveryDate, received_by: receivedBy.trim(), notes: notes.trim() || null },
      {
        onSuccess: (delivery) => {
          toast.success(`${delivery.cof_number} delivered to ${delivery.received_by}.`);
          onClose();
        },
      },
    );
  }

  if (isAlreadyDelivered(mutation.error)) {
    return (
      <ResponsiveDialog
        open
        onOpenChange={(open) => !open && onClose()}
        title="Already Confirmed Delivered"
        description={order.client_name}
        footer={<Button onClick={onClose}>Back to the Queue</Button>}
      >
        <Alert>
          <CircleCheck />
          <AlertDescription>
            <span className="font-mono font-semibold">{order.cof_number}</span> was already confirmed delivered. Nothing was recorded
            twice. The details are in Delivery History.
          </AlertDescription>
        </Alert>
      </ResponsiveDialog>
    );
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !mutation.isPending && onClose()}
      title={title}
      description={
        <>
          {order.client_name} · <span className="font-mono font-semibold text-foreground">{formatMoney(order.order_total)}</span>
        </>
      }
      footer={
        <>
          <Button variant="outline" disabled={mutation.isPending} onClick={onClose}>
            Cancel
          </Button>
          <LoadingButton type="submit" form="confirm-delivery-form" disabled={!isOnline} isPending={mutation.isPending} pendingText="Confirming…">
            Confirm Delivered
          </LoadingButton>
        </>
      }
    >
      <SubmitForm id="confirm-delivery-form" onSubmit={handleSubmit} className="flex flex-col gap-3">
        <FormError message={isOnline ? getGeneralError(mutation.error, FIELDS) : OFFLINE_MESSAGE} />
        <p className="text-sm text-foreground-soft md:text-ui">{order.delivery_address}</p>
        <FormField label="Received By" htmlFor="delivery-received-by" required error={fieldErrors.received_by}>
          <Input
            {...fieldA11yProps("delivery-received-by", fieldErrors.received_by)}
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="done"
            maxLength={NAME_MAX_LENGTH}
            placeholder="Name of the person who signed"
            value={receivedBy}
            onChange={(event) => {
              setReceivedBy(event.target.value);
              clearError("received_by");
            }}
          />
        </FormField>
        <FormField label="Delivery Date" htmlFor="delivery-date" required error={fieldErrors.delivery_date}>
          <Input
            {...fieldA11yProps("delivery-date", fieldErrors.delivery_date)}
            type="date"
            max={today}
            className="md:w-48"
            value={deliveryDate}
            onChange={(event) => {
              setDeliveryDate(event.target.value);
              clearError("delivery_date");
            }}
          />
        </FormField>
        <FormField label="Notes" htmlFor="delivery-notes" hint="Optional." error={fieldErrors.notes}>
          <Textarea
            {...fieldA11yProps("delivery-notes", fieldErrors.notes, true)}
            rows={2}
            maxLength={NOTES_MAX_LENGTH}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </FormField>
      </SubmitForm>
    </ResponsiveDialog>
  );
}
