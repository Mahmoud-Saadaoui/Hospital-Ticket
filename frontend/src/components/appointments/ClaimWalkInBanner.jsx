import { Button, Callout, Flex, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useClaimableProfiles, useClaimWalkIn, useDeclineClaim } from "../../hooks/useWalkInClaim";
import { getApiErrorMessage } from "../../utils/apiError";
import FormError from "../common/FormError";

// T56: appointments the clinic booked under this account's verified email.
// Nothing moves until the patient confirms it is them.
const ClaimWalkInBanner = () => {
  const { t } = useTranslation();
  const claimable = useClaimableProfiles();
  const claim = useClaimWalkIn();
  const decline = useDeclineClaim();
  const profiles = claimable.data?.data?.profiles ?? [];
  if (!profiles.length) return null;

  const busy = claim.isPending || decline.isPending;
  const error = claim.error || decline.error;

  return (
    <Flex direction="column" gap="3" asChild>
      <section aria-label={t("claim.title")}>
        {profiles.map((profile) => {
          const name = [profile.firstName, profile.lastName].filter(Boolean).join(" ");
          return (
            <Callout.Root key={profile._id} color="blue" role="region">
              <Callout.Text>{t("claim.question", { name })}</Callout.Text>
              <Callout.Text size="1">
                {t("claim.count", { count: profile.appointmentCount })}
              </Callout.Text>
              <Flex gap="3" wrap="wrap" justify="end">
                <Button
                  variant="soft"
                  color="gray"
                  disabled={busy}
                  onClick={() => decline.mutate(profile._id)}
                >
                  {t("claim.no")}
                </Button>
                <Button disabled={busy} onClick={() => claim.mutate(profile._id)}>
                  {t("claim.yes")}
                </Button>
              </Flex>
            </Callout.Root>
          );
        })}
        {error && <FormError>{getApiErrorMessage(error, t("errors.generic"), t)}</FormError>}
        {claim.isSuccess && (
          <Text color="green" role="status">
            {t("claim.success")}
          </Text>
        )}
      </section>
    </Flex>
  );
};

export default ClaimWalkInBanner;
