import { useState } from "react";
import { Percent } from "lucide-react";
import { COF_PERMISSIONS, hasPermission } from "@/components/sales/cofRules";
import { SetDiscountDialog } from "@/components/sales/DiscountDialogs";
import { Button } from "@/components/ui/button";
import { useMeQuery } from "@/hooks/useAuth";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import type { ExpiryAlert } from "@/types/salesAnalytics";

interface SuggestedDiscountButtonProps {
  alert: ExpiryAlert;
}

export function SuggestedDiscountButton({ alert }: SuggestedDiscountButtonProps) {
  const user = useMeQuery().data;
  const isOnline = useOnlineStatus();
  const [open, setOpen] = useState(false);

  if (alert.suggested_discount_percent === null || !hasPermission(user, COF_PERMISSIONS.setDiscount)) {
    return null;
  }

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        aria-label={`Apply discount to ${alert.item.name}`}
        disabled={!isOnline}
        title={isOnline ? undefined : "Reconnect to change discounts"}
        onClick={() => setOpen(true)}
      >
        <Percent />
        Apply Discount
      </Button>
      {open && (
        <SetDiscountDialog
          client={null}
          item={{ ...alert.item, category: null, unit: null }}
          currentPercent={alert.suggested_discount_percent}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
