import { useState } from "react";
import { Box, Card, Container, Flex, Link as RadixLink, Text, TextField } from "@radix-ui/themes";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useAuth from "../hooks/useAuth";
import { useResetPassword } from "../hooks/usePassword";
import getApiError, { getApiErrorMessage } from "../utils/apiError";
import LoadingButton from "../components/common/LoadingButton";
import FormError from "../components/common/FormError";

const PasswordField = ({ id, label, value, onChange, describedBy }) => (
  <Box>
    <Text
      as="label"
      htmlFor={id}
      size="2"
      weight="medium"
      style={{ display: "block", marginBlockEnd: "6px" }}
    >
      {label}
    </Text>
    <TextField.Root
      id={id}
      type="password"
      autoComplete="new-password"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-describedby={describedBy}
      required
    />
  </Box>
);

const ResetPasswordPage = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const { isAuthenticated, logout } = useAuth();
  const reset = useResetPassword();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mismatch, setMismatch] = useState(false);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (password !== confirm) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    reset.mutate(
      { token, password },
      {
        // The server revoked every session; drop the local one too.
        onSuccess: () => {
          if (isAuthenticated) logout().catch(() => {});
        },
      }
    );
  };

  const tokenRejected = reset.isError && getApiError(reset.error).code === "RESET_TOKEN_INVALID";
  const errorMessage = mismatch
    ? t("passwordReset.mismatch")
    : reset.isError
      ? getApiErrorMessage(reset.error, t("errors.generic"), t)
      : "";

  return (
    <Container size="1" py="9">
      <Flex direction="column" align="center" justify="center" style={{ minHeight: "60vh" }}>
        <Card size="4" style={{ width: "100%", maxWidth: "460px" }}>
          <Flex direction="column" gap="4" p="4">
            <Text size="6" weight="bold" as="h1" style={{ textAlign: "center" }}>
              {t("passwordReset.resetTitle")}
            </Text>

            {!token && (
              <FormError>
                {t("errors.resetTokenInvalid")}
              </FormError>
            )}

            {token && reset.isSuccess && (
              <Text color="green" role="status" aria-live="polite">
                {t("passwordReset.successText")}
              </Text>
            )}

            {token && !reset.isSuccess && (
              <form onSubmit={handleSubmit}>
                <Flex direction="column" gap="3">
                  {errorMessage && (
                    <FormError id="reset-error">
                      {errorMessage}
                    </FormError>
                  )}
                  <PasswordField
                    id="reset-password"
                    label={t("passwordReset.newPasswordLabel")}
                    value={password}
                    onChange={setPassword}
                    describedBy="reset-hint"
                  />
                  <Text id="reset-hint" size="1" color="gray">
                    {t("auth.passwordHint")}
                  </Text>
                  <PasswordField
                    id="reset-password-confirm"
                    label={t("passwordReset.confirmPasswordLabel")}
                    value={confirm}
                    onChange={setConfirm}
                    describedBy={errorMessage ? "reset-error" : undefined}
                  />
                  <LoadingButton type="submit" loading={reset.isPending}>
                    {t("passwordReset.submitButton")}
                  </LoadingButton>
                </Flex>
              </form>
            )}

            {(!token || tokenRejected) && (
              <RadixLink asChild size="2" style={{ textAlign: "center" }}>
                <Link to="/forgot-password">{t("passwordReset.requestNewLink")}</Link>
              </RadixLink>
            )}
            <RadixLink asChild size="2" style={{ textAlign: "center" }}>
              <Link to="/login">{t("passwordReset.backToLogin")}</Link>
            </RadixLink>
          </Flex>
        </Card>
      </Flex>
    </Container>
  );
};

export default ResetPasswordPage;
