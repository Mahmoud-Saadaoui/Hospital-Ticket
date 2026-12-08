import { useState } from "react";
import { Button, Callout, Dialog, Flex, Text, TextArea } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";

const REASON_MAX_LENGTH = 500;

// Asks for a cancellation reason before cancelling.
function CancelAppointmentDialog({ appointment, isPending, errorMessage, onConfirm, onClose }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState("");

  const close = () => {
    setReason("");
    onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    const done = await onConfirm(reason.trim());
    if (done) setReason("");
  };

  return (
    <Dialog.Root open={Boolean(appointment)} onOpenChange={(open) => !open && close()}>
      <Dialog.Content maxWidth="440px">
        <Dialog.Title>{t("workspace.cancelTitle")}</Dialog.Title>
        <Dialog.Description size="2" mb="3">
          {appointment?.patient?.name || "—"}
        </Dialog.Description>
        <form className="form-stack" onSubmit={submit}>
          <Text as="label" className="form-field" size="2" weight="medium">
            {t("workspace.cancelReason")}
            <TextArea
              required
              value={reason}
              maxLength={REASON_MAX_LENGTH}
              onChange={(event) => setReason(event.target.value)}
            />
          </Text>
          {errorMessage && (
            <Callout.Root color="red" role="alert" mt="3">
              <Callout.Text>{errorMessage}</Callout.Text>
            </Callout.Root>
          )}
          <Flex gap="2" justify="end" mt="3">
            <Button type="button" variant="soft" color="gray" onClick={close}>
              {t("workspace.keep")}
            </Button>
            <Button type="submit" color="red" disabled={isPending || !reason.trim()}>
              {t("workspace.confirmCancel")}
            </Button>
          </Flex>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}

export default CancelAppointmentDialog;
