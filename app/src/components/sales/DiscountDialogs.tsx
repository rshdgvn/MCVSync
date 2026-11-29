import { useState } from "react";
import { FormError } from "@/components/FormError";
import { FormField, fieldA11yProps } from "@/components/FormField";
import { LoadingButton } from "@/components/LoadingButton";
import { ResponsiveDialog } from "@/components/ResponsiveDialog";
import { SubmitForm } from "@/components/SubmitForm";
import { ClientCombobox } from "@/components/sales/ClientCombobox";
import { SalesItemCombobox } from "@/components/sales/SalesItemCombobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useDiscountHistoryQuery, useDiscountsQuery, useSetDiscountMutation } from "@/hooks/useClients";
import { getErrorMessage, getFieldErrors, getGeneralError } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { toast } from "@/stores/toast.store";
import type { StandingDiscount } from "@/types/client";
import type { ClientProfile, SalesItem } from "@/types/clientOrderForm";
import type { Item } from "@/types/inventory";

const FIELDS = ["client_id", "item_id", "discount_percent"];
const MAX_PERCENT = 100;

export function toSalesItem(item: Item): SalesItem {
  return { id: item.id, name: item.name, sku: item.sku, category: item.category, unit: item.unit };
}

interface SetDiscountDialogProps {
  client: ClientProfile | null;
  item: SalesItem | null;
  currentPercent: number | null;
  onClose: () => void;
}

export function SetDiscountDialog({ client: initialClient, item: initialItem, currentPercent, onClose }: SetDiscountDialogProps) {
  const mutation = useSetDiscountMutation();
  const [client, setClient] = useState(initialClient);
  const [item, setItem] = useState(initialItem);
  const [percent, setPercent] = useState(currentPercent === null ? "" : String(currentPercent));
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const standing = useDiscountsQuery({ client_id: client?.id, item_id: item?.id, per_page: 1 }, client !== null && item !== null);
  const standingPercent = client && item && !standing.isPlaceholderData ? standing.data?.data[0]?.discount_percent : undefined;
  const fieldErrors = { ...getFieldErrors(mutation.error), ...clientErrors };

  function handleSubmit() {
    const value = Number(percent);
    const errors: Record<string, string> = {};
    if (!client) {
      errors.client_id = "Choose the client.";
    }
    if (!item) {
      errors.item_id = "Choose the item.";
    }
    if (percent.trim() === "" || !Number.isFinite(value) || value < 0 || value > MAX_PERCENT) {
      errors.discount_percent = "Enter a discount from 0 to 100%.";
    }
    setClientErrors(errors);
    if (Object.keys(errors).length > 0 || !client || !item) {
      return;
    }
    return mutation.mutateAsync(
      { client_id: client.id, item_id: item.id, discount_percent: value },
      {
        onSuccess: () => {
          toast.success(`${client.name} now gets ${value}% off ${item.name}.`);
          onClose();
        },
      },
    );
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !mutation.isPending && onClose()}
      title="Set Discount"
      description="Adds a new standing discount. Earlier rates stay in the history."
      footer={
        <>
          <Button variant="outline" disabled={mutation.isPending} onClick={onClose}>
            Cancel
          </Button>
          <LoadingButton type="submit" form="set-discount-form" isPending={mutation.isPending} pendingText="Saving…">
            Save Discount
          </LoadingButton>
        </>
      }
    >
      <SubmitForm id="set-discount-form" onSubmit={handleSubmit} className="flex flex-col gap-3">
        <FormError message={getGeneralError(mutation.error, FIELDS)} />
        <FormField label="Client" htmlFor="discount-client" required error={fieldErrors.client_id}>
          <ClientCombobox id="discount-client" value={client} invalid={Boolean(fieldErrors.client_id)} onChange={setClient} />
        </FormField>
        <FormField label="Item" htmlFor="discount-item" required error={fieldErrors.item_id}>
          <SalesItemCombobox id="discount-item" value={item} invalid={Boolean(fieldErrors.item_id)} onChange={setItem} />
        </FormField>
        <FormField
          label="Discount %"
          htmlFor="discount-percent"
          required
          error={fieldErrors.discount_percent}
          hint={standingPercent === undefined ? undefined : `This client now gets ${standingPercent}% off this item.`}
        >
          <Input
            {...fieldA11yProps("discount-percent", fieldErrors.discount_percent, standingPercent !== undefined)}
            type="number"
            inputMode="decimal"
            min={0}
            max={MAX_PERCENT}
            step="0.01"
            className="font-mono md:w-32"
            value={percent}
            onChange={(event) => setPercent(event.target.value)}
          />
        </FormField>
      </SubmitForm>
    </ResponsiveDialog>
  );
}

export function DiscountHistoryDialog({ discount, onClose }: { discount: StandingDiscount; onClose: () => void }) {
  const clientId = discount.client?.id ?? 0;
  const itemId = discount.item?.id ?? 0;
  const history = useDiscountHistoryQuery(clientId, itemId);

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Discount History"
      description={`${discount.client?.name} · ${discount.item?.name}`}
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      {history.isPending ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : history.isError ? (
        <FormError message={getErrorMessage(history.error)} />
      ) : (
        <ol className="flex flex-col divide-y divide-border-subtle border border-border-subtle" aria-label="Discount changes, newest first">
          {(history.data ?? []).map((row, index) => (
            <li key={row.id} className="flex items-baseline justify-between gap-3 px-3 py-2.5">
              <span className="flex flex-col">
                <span className="text-sm md:text-ui">{formatDateTime(row.created_at)}</span>
                <span className="text-xs text-muted-foreground">
                  {row.set_by ? `Set by ${row.set_by}` : "Set by a removed account"}
                  {index === 0 && " · current"}
                </span>
              </span>
              <span className="font-mono text-base font-semibold">{row.discount_percent}%</span>
            </li>
          ))}
        </ol>
      )}
    </ResponsiveDialog>
  );
}
