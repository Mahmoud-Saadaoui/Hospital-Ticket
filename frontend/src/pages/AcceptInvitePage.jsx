import { useState } from "react";
import { Box, Card, Checkbox, Container, Flex, Heading, Link as RadixLink, Text, TextField } from "@radix-ui/themes";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAcceptInvite } from "../hooks/useWalkInClaim";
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

// T56: a walk-in patient activates an account from the ticket email. The
// account takes over the profile the clinic created, so the bookings appear.
const AcceptInvitePage = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const accept = useAcceptInvite();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [localError, setLocalError] = useState("");

  const handleSubmit = (event) => {
    event.preventDefault();
    if (password !== confirm) {
      setLocalError(t("passwordReset.mismatch"));
      return;
    }
    if (!acceptPrivacy) {
      setLocalError(t("errors.consentRequired"));
      return;
    }
    setLocalError("");
    accept.mutate({ token, password, acceptPrivacy });
  };

  const code = accept.isError ? getApiError(accept.error).code : null;
  const errorMessage =
    localError || (accept.isError ? getApiErrorMessage(accept.error, t("errors.generic"), t) : "");

  return (
    <Container size="1" py="9">
      <Flex direction="column" align="center" justify="center" style={{ minHeight: "60vh" }}>
        <Card size="4" style={{ width: "100%", maxWidth: "460px" }}>
          <Flex direction="column" gap="4" p="4">
            <Heading size="6" as="h1" align="center">
              {t("invite.title")}
            </Heading>

            {!token && <FormError>{t("errors.inviteInvalid")}</FormError>}

            {token && accept.isSuccess && (
              <Text color="green" role="status" aria-live="polite">
                {t("invite.successText")}
              </Text>
            )}

            {token && !accept.isSuccess && (
              <form onSubmit={handleSubmit}>
                <Flex direction="column" gap="3">
                  <Text size="2" color="gray">
                    {t("invite.hint")}
                  </Text>
                  {errorMessage && <FormError id="invite-error">{errorMessage}</FormError>}
                  <PasswordField
                    id="invite-password"
                    label={t("passwordReset.newPasswordLabel")}
                    value={password}
                    onChange={setPassword}
                    describedBy="invite-hint"
                  />
                  <Text id="invite-hint" size="1" color="gray">
                    {t("auth.passwordHint")}
                  </Text>
                  <PasswordField
                    id="invite-password-confirm"
                    label={t("passwordReset.confirmPasswordLabel")}
                    value={confirm}
                    onChange={setConfirm}
                    describedBy={errorMessage ? "invite-error" : undefined}
                  />
                  <Text as="label" size="2" htmlFor="invite-privacy">
                    <Flex gap="2" align="start">
                      <Checkbox
                        id="invite-privacy"
                        checked={acceptPrivacy}
                        onCheckedChange={(checked) => setAcceptPrivacy(checked === true)}
                        aria-required="true"
                      />
                      <span>
                        {t("privacy.registerConsent")}{" "}
                        <RadixLink asChild>
                          <Link to="/privacy" target="_blank" rel="noopener">
                            {t("privacy.readPolicy")}
                          </Link>
                        </RadixLink>
                      </span>
                    </Flex>
                  </Text>
                  <LoadingButton type="submit" loading={accept.isPending}>
                    {t("invite.submitButton")}
                  </LoadingButton>
                </Flex>
              </form>
            )}

            {code === "USER_ALREADY_EXISTS" && (
              <Text size="2" color="gray">
                {t("invite.existingAccount")}
              </Text>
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

export default AcceptInvitePage;
