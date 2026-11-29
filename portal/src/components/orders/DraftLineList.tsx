import { Trash2 } from "lucide-react";
import { QuantityInput } from "@/components/QuantityInput";
import { Button } from "@/components/ui/button";
import type { DraftLine } from "@/stores/orderDraft.store";
import type { Item } from "@/types/inventory";

export const MAX_LINE_QUANTITY = 100_000;

const UNAVAILABLE_MESSAGE = "This item is no longer available. Remove it to continue.";

interface DraftLineListProps {
  lines: DraftLine[];
  onQuantityChange: (item: Item, quantity: number) => void;
  errors?: Record<string, string>;
  disabled?: boolean;
}

export function DraftLineList({ lines, onQuantityChange, errors = {}, disabled = false }: DraftLineListProps) {
  return (
    <ul aria-label="Items in your order" className="flex flex-col divide-y divide-border-subtle">
      {lines.map(({ item, quantity }, index) => {
        const unavailable = errors[`items.${index}.item_id`] !== undefined;
        const error = unavailable ? UNAVAILABLE_MESSAGE : errors[`items.${index}.quantity`];

        return (
          <li key={item.id} className="flex flex-wrap items-center gap-2 py-2.5">
            <span className="min-w-0 flex-1 basis-full text-sm text-foreground sm:basis-0 md:text-ui">
              {item.name}
              {item.unit && <span className="text-muted-foreground"> · {item.unit.name}</span>}
            </span>
            <QuantityInput
              label={`quantity for ${item.name}`}
              value={quantity}
              min={1}
              max={MAX_LINE_QUANTITY}
              disabled={disabled}
              onChange={(next) => onQuantityChange(item, next)}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="ml-auto sm:ml-0"
              aria-label={`Remove ${item.name}`}
              disabled={disabled}
              onClick={() => onQuantityChange(item, 0)}
            >
              <Trash2 />
            </Button>
            {error && (
              <p role="alert" className="basis-full text-xs text-danger">
                {error}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
