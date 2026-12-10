import { useState } from "react";
import { Box, Card, Container, Flex, Link as RadixLink, Text, TextField } from "@radix-ui/themes";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useForgotPassword } from "../hooks/usePassword";
import { getApiErrorMessage } from "../utils/apiError";
import LoadingButton from "../components/common/LoadingButton";

const ForgotPasswordPage = () => {
  const { t, i18n } = useTranslation();
  const [identifier, setIdentifier] = useState("");
  const forgot = useForgotPassword();

  const handleSubmit = (event) => {
    event.preventDefault();
    forgot.mutate({ identifier: identifier.trim(), locale: i18n.resolvedLanguage });
  };

  return (
    <Container size="1" py="9">
      <Flex direction="column" align="center" justify="center" style={{ minHeight: "60vh" }}>
        <Card size="4" style={{ width: "100%", maxWidth: "460px" }}>
          <Flex direction="column" gap="4" p="4">
            <Text size="6" weight="bold" as="h1" style={{ textAlign: "center" }}>
              {t("passwordReset.forgotTitle")}
            </Text>

            {forgot.isSuccess ? (
              <Text color="green" role="status" aria-live="polite">
                {t("passwordReset.sentText")}
              </Text>
            ) : (
              <form onSubmit={handleSubmit}>
                <Flex direction="column" gap="3">
                  <Text size="2" color="gray">{t("passwordReset.forgotHint")}</Text>
                  <Box>
                    <Text
                      as="label"
                      htmlFor="forgot-identifier"
                      size="2"
                      weight="medium"
                      style={{ display: "block", marginBlockEnd: "6px" }}
                    >
                      {t("auth.identifierLabel")}
                    </Text>
                    <TextField.Root
                      id="forgot-identifier"
                      type="text"
                      dir="ltr"
                      autoCapitalize="none"
                      spellCheck={false}
                      autoComplete="username"
                      value={identifier}
                      onChange={(event) => setIdentifier(event.target.value)}
                      required
                    />
                  </Box>
                  <LoadingButton type="submit" loading={forgot.isPending}>
                    {t("passwordReset.sendButton")}
                  </LoadingButton>
                  {forgot.isError && (
                    <Text size="2" color="red" role="alert">
                      {getApiErrorMessage(forgot.error, t("errors.generic"), t)}
                    </Text>
                  )}
                </Flex>
              </form>
            )}

            <Text size="1" color="gray">{t("passwordReset.staffNote")}</Text>
            <RadixLink asChild size="2" style={{ textAlign: "center" }}>
              <Link to="/login">{t("passwordReset.backToLogin")}</Link>
            </RadixLink>
          </Flex>
        </Card>
      </Flex>
    </Container>
  );
};

export default ForgotPasswordPage;
