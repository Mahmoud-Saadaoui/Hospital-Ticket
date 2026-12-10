import { Callout, Container, Flex, Link as RadixLink, Text } from "@radix-ui/themes";
import { InfoCircledIcon } from "@radix-ui/react-icons";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import usePrivacyConsent from "../../hooks/usePrivacyConsent";
import { getApiErrorMessage } from "../../utils/apiError";
import LoadingButton from "../common/LoadingButton";

// T42: shown to a logged-in patient who has not accepted the current privacy
// policy version. Booking is refused by the API (CONSENT_REQUIRED) until then.
const PrivacyConsentBanner = () => {
  const { t } = useTranslation();
  const { needsConsent, accept } = usePrivacyConsent();

  if (!needsConsent) return null;

  return (
    <Container size="4" px="4" pt="3">
      <Callout.Root color="blue" role="status">
        <Callout.Icon>
          <InfoCircledIcon />
        </Callout.Icon>
        <Flex direction="column" gap="2">
          <Text size="2">
            {t("privacy.bannerText")}{" "}
            <RadixLink asChild>
              <Link to="/privacy">{t("privacy.readPolicy")}</Link>
            </RadixLink>
          </Text>
          <Flex align="center" gap="3" wrap="wrap">
            <LoadingButton size="1" loading={accept.isPending} onClick={() => accept.mutate()}>
              {t("privacy.acceptButton")}
            </LoadingButton>
            {accept.isError && (
              <Text size="2" color="red" role="alert">
                {getApiErrorMessage(accept.error, t("errors.generic"), t)}
              </Text>
            )}
          </Flex>
        </Flex>
      </Callout.Root>
    </Container>
  );
};

export default PrivacyConsentBanner;
