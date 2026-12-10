import { useState } from "react";
import { Button, Callout, Dialog, Flex, Text, TextField } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { DownloadIcon, ExclamationTriangleIcon, TrashIcon } from "@radix-ui/react-icons";
import { useDeleteMyAccount, useExportMyData } from "../../hooks/usePrivacyData";
import { getApiErrorMessage } from "../../utils/apiError";
import GoogleSignInButton from "../auth/GoogleSignInButton";

// T43: a patient downloads their data or deletes (anonymizes) their account.
// Deletion asks for the password, or a fresh Google sign-in for an account
// that has no password.
const PrivacyDataSection = ({ hasPassword }) => {
  const { t } = useTranslation();
  const exportMutation = useExportMyData();
  const deleteMutation = useDeleteMyAccount();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");

  const close = () => {
    if (deleteMutation.isPending) return;
    setPassword("");
    deleteMutation.reset();
    setOpen(false);
  };

  const confirmDelete = async (payload) => {
    try {
      await deleteMutation.mutateAsync(payload);
    } catch {
      // The error is shown inside the dialog.
    }
  };

  const submitPassword = (event) => {
    event.preventDefault();
    confirmDelete({ password });
  };

  return (
    <Flex direction="column" gap="3">
      <Text size="5" weight="bold" as="h2">
        {t("profile.data.title")}
      </Text>
      <Text color="gray">{t("profile.data.intro")}</Text>

      {exportMutation.isError && (
        <Text color="red" role="alert">
          {getApiErrorMessage(exportMutation.error, t("errors.generic"), t)}
        </Text>
      )}
      <Flex gap="3" wrap="wrap">
        <Button
          type="button"
          variant="soft"
          loading={exportMutation.isPending}
          onClick={() => exportMutation.mutate()}
        >
          <DownloadIcon aria-hidden="true" />
          {t("profile.data.exportButton")}
        </Button>
        <Button type="button" color="red" variant="soft" onClick={() => setOpen(true)}>
          <TrashIcon aria-hidden="true" />
          {t("profile.data.deleteButton")}
        </Button>
      </Flex>

      <Dialog.Root open={open} onOpenChange={(next) => !next && close()}>
        <Dialog.Content maxWidth="460px">
          <Dialog.Title>{t("profile.data.deleteTitle")}</Dialog.Title>
          <Callout.Root color="red" mb="4">
            <Callout.Icon>
              <ExclamationTriangleIcon />
            </Callout.Icon>
            <Callout.Text>{t("profile.data.deleteWarning")}</Callout.Text>
          </Callout.Root>

          {deleteMutation.isError && (
            <Text color="red" size="2" role="alert" as="p" mb="3">
              {getApiErrorMessage(deleteMutation.error, t("errors.generic"), t)}
            </Text>
          )}

          {hasPassword ? (
            <form className="form-stack" onSubmit={submitPassword}>
              <Text as="label" className="form-field" size="2" weight="medium">
                {t("profile.data.confirmPassword")}
                <TextField.Root
                  type="password"
                  autoComplete="current-password"
                  dir="ltr"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  autoFocus
                />
              </Text>
              <Flex gap="3" justify="end" wrap="wrap">
                <Button type="button" variant="soft" color="gray" onClick={close}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" color="red" loading={deleteMutation.isPending}>
                  {t("profile.data.confirmButton")}
                </Button>
              </Flex>
            </form>
          ) : (
            <Flex direction="column" gap="3">
              <Text size="2">{t("profile.data.confirmGoogle")}</Text>
              <GoogleSignInButton
                text="continue_with"
                onCredential={(googleCredential) => confirmDelete({ googleCredential })}
              />
              <Flex justify="end">
                <Button type="button" variant="soft" color="gray" onClick={close}>
                  {t("common.cancel")}
                </Button>
              </Flex>
            </Flex>
          )}
        </Dialog.Content>
      </Dialog.Root>
    </Flex>
  );
};

export default PrivacyDataSection;
