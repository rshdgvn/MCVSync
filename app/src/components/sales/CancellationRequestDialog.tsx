import { CircleCheck, CircleX } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import type { SubmitHandler } from "@/hooks/useSubmitOnce";
import { getErrorMessage } from "@/lib/errors";
import type { CancellationDecision } from "@/types/clientOrderForm";

interface CancellationRequestDialogProps {
  decision: CancellationDecision | null;
  cofNumber: string;
  picked: boolean | null;
  isPending: boolean;
  error: unknown;
  onConfirm: SubmitHandler;
  onClose: () => void;
}

function confirmText(cofNumber: string, picked: boolean | null) {
  const number = <span className="font-mono font-semibold">{cofNumber}</span>;
  if (picked === false) {
    return <>{number} is cancelled and its reserved stock is released. This can't be undone.</>;
  }
  return (
    <>
      {number} is cancelled. Any stock already picked goes back to the batches it came from, the rest of the reservation is
      released, and the DR number is voided. This can't be undone.
    </>
  );
}

export function CancellationRequestDialog({ decision, cofNumber, picked, isPending, error, onConfirm, onClose }: CancellationRequestDialogProps) {
  return (
    <ConfirmDialog
      open={decision !== null}
      onOpenChange={(open) => !open && onClose()}
      title={decision === "decline" ? "Decline Cancellation?" : "Confirm Cancellation?"}
      description={
        decision === "decline" ? (
          <>
            <span className="font-mono font-semibold">{cofNumber}</span> continues as normal, picking can resume, and the client's
            request is cleared.
          </>
        ) : (
          confirmText(cofNumber, picked)
        )
      }
      confirmLabel={decision === "decline" ? "Decline Request" : "Cancel Order"}
      destructive={decision === "confirm"}
      isPending={isPending}
      error={error ? getErrorMessage(error) : null}
      onConfirm={onConfirm}
    />
  );
}

interface CancellationRequestButtonsProps {
  disabledReason: string | undefined;
  onDecide: (decision: CancellationDecision) => void;
}

export function CancellationRequestButtons({ disabledReason, onDecide }: CancellationRequestButtonsProps) {
  return (
    <span className="mt-2 flex flex-wrap gap-2">
      <Button size="sm" variant="destructive" disabled={disabledReason !== undefined} title={disabledReason} onClick={() => onDecide("confirm")}>
        <CircleCheck />
        Confirm Cancellation
      </Button>
      <Button size="sm" variant="outline" disabled={disabledReason !== undefined} title={disabledReason} onClick={() => onDecide("decline")}>
        <CircleX />
        Decline
      </Button>
    </span>
  );
}
