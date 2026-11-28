import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { PauseCircle, Send } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FormError } from "@/components/FormError";
import { FormField, fieldA11yProps } from "@/components/FormField";
import { LoadingButton } from "@/components/LoadingButton";
import { QuantityProgress } from "@/components/QuantityProgress";
import { ResponsiveDialog } from "@/components/ResponsiveDialog";
import { StatusBadge } from "@/components/StatusBadge";
import { SubmitForm } from "@/components/SubmitForm";
import { billedAsPicked, shortCofLines } from "@/components/sales/cofRules";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useApproveDispatchMutation, useHoldDispatchMutation } from "@/hooks/useSalesFollowUps";
import { getErrorMessage, getFieldErrors, getGeneralError } from "@/lib/errors";
import { formatDateTime, formatMoney } from "@/lib/format";
import { toast } from "@/stores/toast.store";
import type { CofSummary } from "@/types/clientOrderForm";

const NOTE_MAX_LENGTH = 1000;
const OFFLINE_REASON = "Reconnect to decide on dispatch";

type ReviewStep = "review" | "approve" | "hold";

interface DispatchReviewDialogProps {
  cof: CofSummary;
  canDecide: boolean;
  onClose: () => void;
}

export function DispatchReviewDialog({ cof, canDecide, onClose }: DispatchReviewDialogProps) {
  const isOnline = useOnlineStatus();
  const approve = useApproveDispatchMutation(cof.id);
  const hold = useHoldDispatchMutation(cof.id);
  const [step, setStep] = useState<ReviewStep>("review");
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const lines = cof.items ?? [];
  const short = shortCofLines(lines);
  const billed = billedAsPicked(lines);
  const blockedReason = isOnline ? undefined : OFFLINE_REASON;

  function confirmApprove() {
    return approve.mutateAsync(note.trim() || null, {
      onSuccess: (updated) => {
        toast.success(`${updated.cof_number} is ready for delivery with what was picked.`);
        onClose();
      },
    });
  }

  function submitHold() {
    if (!note.trim()) {
      setNoteError("Say why this order is on hold.");
      return;
    }
    setNoteError(null);
    return hold.mutateAsync(note.trim(), {
      onSuccess: (updated) => {
        toast.info(`${updated.cof_number} is on hold.`);
        onClose();
      },
    });
  }

  if (step === "approve") {
    return (
      <ConfirmDialog
        open
        onOpenChange={(open) => !open && setStep("review")}
        title="Approve Dispatch?"
        description={
          <>
            <span className="font-mono font-semibold">{cof.cof_number}</span> goes to Logistics with what was picked. The{" "}
            {short.length} short {short.length === 1 ? "line is" : "lines are"} accepted, and the order is billed{" "}
            <span className="font-mono font-semibold">{formatMoney(billed)}</span> for what was picked.
          </>
        }
        confirmLabel="Approve Dispatch"
        isPending={approve.isPending}
        error={approve.isError ? getErrorMessage(approve.error) : null}
        onConfirm={confirmApprove}
      >
        <FormField label="Note (optional)" htmlFor="dispatch-approve-note">
          <Textarea
            id="dispatch-approve-note"
            rows={2}
            maxLength={NOTE_MAX_LENGTH}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </FormField>
      </ConfirmDialog>
    );
  }

  if (step === "hold") {
    const fieldError = noteError ?? getFieldErrors(hold.error).note;
    return (
      <ResponsiveDialog
        open
        onOpenChange={(open) => !open && !hold.isPending && setStep("review")}
        title="Hold Dispatch"
        description={
          <>
            <span className="font-mono font-semibold text-foreground">{cof.cof_number}</span> stays with Sales until you approve it.
          </>
        }
        footer={
          <>
            <Button variant="outline" disabled={hold.isPending} onClick={() => setStep("review")}>
              Back
            </Button>
            <LoadingButton type="submit" form="dispatch-hold-form" isPending={hold.isPending} pendingText="Holding…">
              Hold Order
            </LoadingButton>
          </>
        }
      >
        <SubmitForm id="dispatch-hold-form" onSubmit={submitHold} className="flex flex-col gap-3">
          <FormError message={getGeneralError(hold.error, ["note"])} />
          <FormField label="Why is it on hold?" htmlFor="dispatch-hold-note" required error={fieldError}>
            <Textarea
              {...fieldA11yProps("dispatch-hold-note", fieldError)}
              rows={3}
              maxLength={NOTE_MAX_LENGTH}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </FormField>
        </SubmitForm>
      </ResponsiveDialog>
    );
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Review ${cof.cof_number}`}
      description={cof.client?.name}
      footer={
        <>
          <Button variant="outline" render={<Link to="/sales/cofs/$cofId" params={{ cofId: String(cof.id) }} />}>
            View COF
          </Button>
          {canDecide && (
            <>
              <Button
                variant="outline"
                disabled={blockedReason !== undefined}
                title={blockedReason}
                onClick={() => {
                  hold.reset();
                  setNote(cof.dispatch_hold?.note ?? "");
                  setStep("hold");
                }}
              >
                <PauseCircle />
                Hold
              </Button>
              <Button
                disabled={blockedReason !== undefined}
                title={blockedReason}
                onClick={() => {
                  approve.reset();
                  setNote("");
                  setStep("approve");
                }}
              >
                <Send />
                Approve Dispatch
              </Button>
            </>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {cof.dispatch_hold && (
          <Alert variant="warning">
            <PauseCircle />
            <AlertDescription>
              <span className="font-semibold">On hold</span>
              {cof.dispatch_hold.held_by && ` by ${cof.dispatch_hold.held_by}`} since {formatDateTime(cof.dispatch_hold.held_at)}:{" "}
              {cof.dispatch_hold.note}
            </AlertDescription>
          </Alert>
        )}
        <ul className="flex flex-col divide-y divide-border-subtle border border-border-subtle">
          {lines.map((line) => (
            <li key={line.id} className="flex flex-col gap-1.5 px-3 py-2.5">
              <span className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-sm font-medium md:text-ui">{line.item.name}</span>
                {line.quantity_picked < line.quantity && <StatusBadge status="short" label={`${line.quantity - line.quantity_picked} short`} />}
              </span>
              <QuantityProgress value={line.quantity_picked} total={line.quantity} />
            </li>
          ))}
        </ul>
        <p className="text-sm text-foreground-soft md:text-ui">
          Approving bills <span className="font-mono font-semibold text-foreground">{formatMoney(billed)}</span> for what was picked,
          instead of <span className="font-mono">{formatMoney(cof.total)}</span> for the full order.
        </p>
      </div>
    </ResponsiveDialog>
  );
}
