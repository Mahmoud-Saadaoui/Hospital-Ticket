import { Card, Container, Heading, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useClinic, useClinicBranding } from "../hooks/useClinic";

// T42: the public privacy policy, in the UI language. The text is plain text
// written by the admin (or the shipped template), so line breaks are kept and
// nothing is rendered as HTML.
const PrivacyPage = () => {
  const { t, i18n } = useTranslation();
  const { data: clinic } = useClinic();
  const branding = useClinicBranding();
  const language = (i18n.resolvedLanguage || i18n.language || "fr").split("-")[0];
  const policy = clinic?.privacyPolicy;
  const text = policy?.[language] || policy?.[clinic?.defaultLanguage] || policy?.fr || "";

  return (
    <Container size="3" px="4" py="6">
      <Heading as="h1" size="7" mb="2">
        {t("privacy.title")}
      </Heading>
      <Text as="p" color="gray" size="2" mb="4">
        {branding.name}
        {policy?.version ? ` · ${t("privacy.version", { version: policy.version })}` : ""}
      </Text>
      <Card size="3">
        {text ? (
          <Text
            as="div"
            size="3"
            dir={language === "ar" ? "rtl" : "ltr"}
            style={{ whiteSpace: "pre-wrap", lineHeight: 1.7 }}
            data-testid="privacy-text"
          >
            {text}
          </Text>
        ) : (
          <Text color="gray">{t("privacy.unavailable")}</Text>
        )}
      </Card>
    </Container>
  );
};

export default PrivacyPage;
