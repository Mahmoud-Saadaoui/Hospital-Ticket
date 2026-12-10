import { Callout, Container, Flex, Text } from "@radix-ui/themes";
import { EnvelopeClosedIcon } from "@radix-ui/react-icons";
import { useTranslation } from "react-i18next";
import useAuth from "../../hooks/useAuth";
import { useResendVerificationEmail } from "../../hooks/useEmailVerification";
import { getApiErrorMessage } from "../../utils/apiError";
import LoadingButton from "../common/LoadingButton";

// Shown to a logged-in patient whose email is not verified yet: booking is
// refused by the API until then (EMAIL_NOT_VERIFIED).
const EmailVerificationBanner = () => {
  const { t, i18n } = useTranslation();
  const { user, isAuthenticated } = useAuth();
  const resend = useResendVerificationEmail();

  const roles = user?.roles || [];
  const isPatientOnly = roles.length > 0 && roles.every((role) => role === "patient");
  if (!isAuthenticated || !isPatientOnly || user?.emailVerified !== false || !user?.email) {
    return null;
  }

  return (
    <Container size="4" px="4" pt="3">
      <Callout.Root color="amber" role="status">
        <Callout.Icon>
          <EnvelopeClosedIcon />
        </Callout.Icon>
        <Flex direction="column" gap="2">
          <Text size="2">{t("emailVerification.bannerText", { email: user.email })}</Text>
          <Flex align="center" gap="3" wrap="wrap">
            <LoadingButton
              size="1"
              variant="soft"
              loading={resend.isPending}
              disabled={resend.isSuccess}
              onClick={() =>
                resend.mutate({ email: user.email, locale: i18n.resolvedLanguage })
              }
            >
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
        </Flex>
      </Callout.Root>
    </Container>
  );
};

export default EmailVerificationBanner;
