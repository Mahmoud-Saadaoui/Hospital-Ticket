import { useEffect, useRef, useState } from "react";
import { Box, Flex, Separator, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useClinic } from "../../hooks/useClinic";
import { loadGoogleIdentity } from "../../utils/googleIdentity";

// T37: the official Google button. Shown only when the clinic configured a
// Google client ID (GET /clinic/public). `onCredential` receives the ID token.
const GoogleSignInButton = ({ onCredential, text = "signin_with" }) => {
  const { t, i18n } = useTranslation();
  const { data: clinic } = useClinic();
  const clientId = clinic?.googleClientId || null;
  const containerRef = useRef(null);
  const callbackRef = useRef(onCredential);
  const [failed, setFailed] = useState(false);
  const language = (i18n.resolvedLanguage || i18n.language || "fr").split("-")[0];

  useEffect(() => {
    callbackRef.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    if (!clientId) return undefined;
    let cancelled = false;
    loadGoogleIdentity()
      .then((googleId) => {
        if (cancelled || !containerRef.current) return;
        googleId.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response?.credential) callbackRef.current?.(response.credential);
          },
        });
        containerRef.current.replaceChildren();
        googleId.renderButton(containerRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "rectangular",
          text,
          locale: language,
          width: 320,
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, language, text]);

  if (!clientId || failed) return null;

  return (
    <Box mt="4">
      <Flex align="center" gap="3" mb="4">
        <Separator size="4" style={{ flex: 1 }} />
        <Text size="2" color="gray">{t("auth.orDivider")}</Text>
        <Separator size="4" style={{ flex: 1 }} />
      </Flex>
      <Flex justify="center">
        <div ref={containerRef} data-testid="google-signin" />
      </Flex>
    </Box>
  );
};

export default GoogleSignInButton;
