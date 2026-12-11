import { Box, Button, Flex, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";

const ErrorState = ({ message, onRetry }) => {
  const { t } = useTranslation();

  return (
    <Box role="alert" className="admin-state admin-state--error">
      <Flex direction="column" align="start" gap="3">
        <Text>{message || t("errors.generic")}</Text>
        {onRetry && (
          <Button type="button" variant="soft" onClick={onRetry}>
            {t("common.retry")}
          </Button>
        )}
      </Flex>
    </Box>
  );
};

export default ErrorState;
