import { useEffect, useRef, useState } from "react";
import { Box, Card, Container, Flex, Link as RadixLink, Text, TextField } from "@radix-ui/themes";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useAuth from "../hooks/useAuth";
import {
  useResendVerificationEmail,
  useVerifyEmail,
} from "../hooks/useEmailVerification";
import { getApiErrorMessage } from "../utils/apiError";
import LoadingButton from "../components/common/LoadingButton";
import FormError from "../components/common/FormError";

const ResendForm = ({ defaultEmail }) => {
  const { t, i18n } = useTranslation();
  const [email, setEmail] = useState(defaultEmail || "");
  const resend = useResendVerificationEmail();

  const handleSubmit = (event) => {
    event.preventDefault();
    resend.mutate({ email: email.trim(), locale: i18n.resolvedLanguage });
  };

  return (
    <form onSubmit={handleSubmit}>
      <Flex direction="column" gap="3">
        <Text size="2" color="gray">{t("emailVerification.resendHint")}</Text>
        <Box>
          <Text
            as="label"
            htmlFor="verify-resend-email"
            size="2"
            weight="medium"
            style={{ display: "block", marginBlockEnd: "6px" }}
          >
            {t("auth.emailLabel")}
          </Text>
          <TextField.Root
            id="verify-resend-email"
            type="email"
            dir="ltr"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </Box>
        <LoadingButton type="submit" loading={resend.isPending}>
          {t("emailVerification.resendButton")}
        </LoadingButton>
        {resend.isSuccess && (
          <Text size="2" color="green" aria-live="polite">
            {t("emailVerification.resendSent")}
          </Text>
        )}
        {resend.isError && (
          <Text size="2" color="red" role="alert">
            {getApiErrorMessage(resend.error, t("errors.generic"), t)}
          </Text>
        )}
      </Flex>
    </form>
  );
};

const VerifyEmailPage = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const { user, isAuthenticated, refreshSession } = useAuth();
  const verify = useVerifyEmail();
  const { mutate } = verify;
  // The token is single-use: send it once even if the effect runs twice.
  const sentToken = useRef(null);

  useEffect(() => {
    if (!token || sentToken.current === token) return;
    sentToken.current = token;
    mutate({ token });
  }, [token, mutate]);

  // Reload the session so the banner and booking reflect the new state. This
  // also covers a session that finished loading after the verification.
  const needsRefresh = verify.isSuccess && isAuthenticated && user?.emailVerified === false;
  useEffect(() => {
    if (needsRefresh) refreshSession().catch(() => {});
  }, [needsRefresh, refreshSession]);

  const failed = !token || verify.isError;

  return (
    <Container size="1" py="9">
      <Flex direction="column" align="center" justify="center" style={{ minHeight: "60vh" }}>
        <Card size="4" style={{ width: "100%", maxWidth: "460px" }}>
          <Flex direction="column" gap="4" p="4">
            <Text size="6" weight="bold" as="h1" style={{ textAlign: "center" }}>
              {t("emailVerification.pageTitle")}
            </Text>

            {!failed && !verify.isSuccess && (
              <Text role="status" aria-live="polite" align="center">
                {t("emailVerification.verifying")}
              </Text>
            )}

            {verify.isSuccess && (
              <Flex direction="column" gap="3" align="center">
                <Text color="green" role="status" aria-live="polite" align="center">
                  {t("emailVerification.successText")}
                </Text>
                <RadixLink asChild>
                  {isAuthenticated ? (
                    <Link to="/doctors">{t("emailVerification.bookNow")}</Link>
                  ) : (
                    <Link to="/login">{t("auth.signinLink")}</Link>
                  )}
                </RadixLink>
              </Flex>
            )}

            {failed && (
              <>
                <FormError>
                  {token
                    ? getApiErrorMessage(verify.error, t("errors.emailTokenInvalid"), t)
                    : t("errors.emailTokenInvalid")}
                </FormError>
                <ResendForm defaultEmail={user?.email} />
              </>
            )}
          </Flex>
        </Card>
      </Flex>
    </Container>
  );
};

export default VerifyEmailPage;
