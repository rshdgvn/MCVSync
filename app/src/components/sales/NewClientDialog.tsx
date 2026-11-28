import { useState } from "react";
import { FormError } from "@/components/FormError";
import { FormField, fieldA11yProps } from "@/components/FormField";
import { LoadingButton } from "@/components/LoadingButton";
import { ResponsiveDialog } from "@/components/ResponsiveDialog";
import { SelectField } from "@/components/SelectField";
import { SubmitForm } from "@/components/SubmitForm";
import { CLIENT_TYPES } from "@/components/sales/clientRules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCreateClientMutation, useZonesQuery } from "@/hooks/useClients";
import { useBranchesQuery } from "@/hooks/useStaff";
import { getFieldErrors, getGeneralError } from "@/lib/errors";
import { toast } from "@/stores/toast.store";
import type { ClientType } from "@/types/client";
import type { ClientProfile } from "@/types/clientOrderForm";

const FIELDS = ["name", "email", "password", "address", "contact", "zone_id", "client_type", "branch_id"];
const MIN_PASSWORD_LENGTH = 8;

interface NewClientDialogProps {
  chooseBranch: boolean;
  onCreated: (client: ClientProfile) => void;
  onClose: () => void;
}

export function NewClientDialog({ chooseBranch, onCreated, onClose }: NewClientDialogProps) {
  const mutation = useCreateClientMutation();
  const zones = useZonesQuery();
  const branches = useBranchesQuery(chooseBranch);
  const [form, setForm] = useState({ name: "", email: "", password: "", address: "", contact: "", zoneId: "", clientType: "", branchId: "" });
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const fieldErrors = { ...getFieldErrors(mutation.error), ...clientErrors };
  const set = (field: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [field]: value }));

  function handleSubmit() {
    const errors: Record<string, string> = {};
    const required: [keyof typeof form, string, string][] = [
      ["name", "name", "Enter the client's name."],
      ["email", "email", "Enter the email the client logs in with."],
      ["address", "address", "Enter the delivery address."],
      ["contact", "contact", "Enter a contact number."],
      ["zoneId", "zone_id", "Choose the delivery zone."],
      ["clientType", "client_type", "Choose Direct or Reseller."],
    ];
    for (const [field, key, message] of required) {
      if (!form[field].trim()) {
        errors[key] = message;
      }
    }
    if (form.password.length < MIN_PASSWORD_LENGTH) {
      errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
    }
    setClientErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    return mutation.mutateAsync(
      {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        address: form.address.trim(),
        contact: form.contact.trim(),
        zone_id: Number(form.zoneId),
        client_type: form.clientType as ClientType,
        branch_id: form.branchId ? Number(form.branchId) : null,
      },
      {
        onSuccess: (client) => {
          toast.success(`${client.name} can now log in to the client portal.`);
          onCreated(client);
        },
      },
    );
  }

  const text = (field: keyof typeof form, key: string, label: string, type = "text", autoComplete = "off") => (
    <FormField label={label} htmlFor={`client-${key}`} required error={fieldErrors[key]}>
      <Input
        {...fieldA11yProps(`client-${key}`, fieldErrors[key])}
        type={type}
        autoComplete={autoComplete}
        value={form[field]}
        onChange={(event) => set(field)(event.target.value)}
      />
    </FormField>
  );

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !mutation.isPending && onClose()}
      title="New Client"
      description="Creates the client's portal account and profile."
      footer={
        <>
          <Button variant="outline" disabled={mutation.isPending} onClick={onClose}>
            Cancel
          </Button>
          <LoadingButton type="submit" form="new-client-form" isPending={mutation.isPending} pendingText="Creating…">
            Create Client
          </LoadingButton>
        </>
      }
    >
      <SubmitForm id="new-client-form" onSubmit={handleSubmit} className="flex flex-col gap-3">
        <FormError message={getGeneralError(mutation.error, FIELDS)} />
        {text("name", "name", "Client Name")}
        {text("email", "email", "Login Email", "email")}
        {text("password", "password", "Temporary Password", "password", "new-password")}
        {text("contact", "contact", "Contact #", "tel")}
        {text("address", "address", "Delivery Address")}
        <FormField label="Zone" htmlFor="client-zone_id" required error={fieldErrors.zone_id}>
          <SelectField
            value={form.zoneId}
            onChange={set("zoneId")}
            placeholder={zones.isPending ? "Loading zones…" : "Choose a zone"}
            triggerProps={{ ...fieldA11yProps("client-zone_id", fieldErrors.zone_id), className: "w-full md:w-64" }}
            options={(zones.data ?? []).map((zone) => ({ value: String(zone.id), label: zone.name }))}
          />
        </FormField>
        <FormField label="Client Type" htmlFor="client-client_type" required error={fieldErrors.client_type}>
          <SelectField
            value={form.clientType}
            onChange={set("clientType")}
            placeholder="Direct or Reseller"
            triggerProps={{ ...fieldA11yProps("client-client_type", fieldErrors.client_type), className: "w-full md:w-64" }}
            options={CLIENT_TYPES.map((type) => ({ value: type.value, label: type.label }))}
          />
        </FormField>
        {chooseBranch && (
          <FormField label="Branch" htmlFor="client-branch_id" error={fieldErrors.branch_id} hint="Defaults to the main branch.">
            <SelectField
              value={form.branchId}
              onChange={set("branchId")}
              placeholder="Main branch"
              triggerProps={{ ...fieldA11yProps("client-branch_id", fieldErrors.branch_id), className: "w-full md:w-64" }}
              options={(branches.data ?? []).map((branch) => ({ value: String(branch.id), label: branch.name }))}
            />
          </FormField>
        )}
      </SubmitForm>
    </ResponsiveDialog>
  );
}
