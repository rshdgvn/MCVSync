import { useState } from "react";
import { FormError } from "@/components/FormError";
import { FormField, fieldA11yProps } from "@/components/FormField";
import { LoadingButton } from "@/components/LoadingButton";
import { ResponsiveDialog } from "@/components/ResponsiveDialog";
import { SubmitForm } from "@/components/SubmitForm";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useReportIssueMutation } from "@/hooks/useOrders";
import { getFieldErrors, getGeneralError } from "@/lib/errors";
import { toast } from "@/stores/toast.store";
import type { Order } from "@/types/order";

interface ReportIssueDialogProps {
  order: Order;
  onClose: () => void;
}

const FORM_ID = "report-issue-form";
const MAX_LENGTH = 2000;

export function ReportIssueDialog({ order, onClose }: ReportIssueDialogProps) {
  const isOnline = useOnlineStatus();
  const mutation = useReportIssueMutation(order.id);
  const [description, setDescription] = useState("");
  const [touched, setTouched] = useState(false);
  const missing = touched && description.trim() === "" ? "Tell us what went wrong." : undefined;
  const error = missing ?? getFieldErrors(mutation.error).description;

  async function submit() {
    setTouched(true);
    if (description.trim() === "") {
      return;
    }
    await mutation.mutateAsync(description.trim());
    toast.success("Issue reported. Our team will get back to you.");
    onClose();
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(next) => !next && !mutation.isPending && onClose()}
      title="Report an Issue"
      description={`Tell us what's wrong with ${order.order_number}. You can still confirm receipt afterwards.`}
      footer={
        <>
          <Button variant="outline" disabled={mutation.isPending} onClick={onClose}>
            Cancel
          </Button>
          <LoadingButton type="submit" form={FORM_ID} isPending={mutation.isPending} pendingText="Sending…" disabled={!isOnline}>
            Send Report
          </LoadingButton>
        </>
      }
    >
      <SubmitForm id={FORM_ID} onSubmit={submit} className="flex flex-col gap-3">
        <FormError message={getGeneralError(mutation.error, ["description"])} />
        <FormField label="What happened?" htmlFor="issue-description" required layout="stacked" error={error}>
          <Textarea
            {...fieldA11yProps("issue-description", error)}
            value={description}
            maxLength={MAX_LENGTH}
            placeholder="For example, damaged packaging or a wrong item"
            onChange={(event) => setDescription(event.target.value)}
          />
        </FormField>
      </SubmitForm>
    </ResponsiveDialog>
  );
}
