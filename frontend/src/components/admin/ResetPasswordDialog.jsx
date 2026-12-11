import { useState } from "react";
import { Button, Dialog, Flex, Text, TextField } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { getApiErrorMessage } from "../../utils/apiError";
import FormError from "../common/FormError";

// Shared by the staff and admin pages. `mutation.mutateAsync` receives
// `{ id, newPassword }`; the error stays inside the dialog.
const ResetPasswordDialog = ({ target, mutation, onClose }) => {
  const { t } = useTranslation();
  const [newPassword, setNewPassword] = useState("");

  const close = () => {
    if (mutation.isPending) return;
    setNewPassword("");
    mutation.reset();
    onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    try {
      await mutation.mutateAsync({ id: target._id, newPassword });
      setNewPassword("");
      onClose();
    } catch {
      // The error is shown inside the dialog.
    }
  };

  return (
    <Dialog.Root open={Boolean(target)} onOpenChange={(open) => !open && close()}>
      <Dialog.Content maxWidth="420px">
        <Dialog.Title>{t("staff.resetPassword")}</Dialog.Title>
        <Dialog.Description size="2" mb="4">
          {target?.name}
        </Dialog.Description>
        <form className="form-stack" onSubmit={submit}>
          <Text as="label" className="form-field" size="2" weight="medium">
            {t("staff.newPassword")}
            <TextField.Root
              type="password"
              autoComplete="new-password"
              dir="ltr"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
              autoFocus
            />
          </Text>
          {mutation.error && (
            <FormError>
              {getApiErrorMessage(mutation.error, t("common.error"), t)}
            </FormError>
          )}
          <Flex gap="3" justify="end" wrap="wrap">
            <Button type="button" variant="soft" color="gray" onClick={close}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              {t("common.save")}
            </Button>
          </Flex>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
};

export default ResetPasswordDialog;
