import { Button, Card, Container, Heading, Text } from "@radix-ui/themes";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useAuth from "../hooks/useAuth";

const StaffDashboardPage = () => {
  const { t } = useTranslation();
  const { user } = useAuth();

  return (
    <Container size="3" py="8">
      <Card>
        <Heading size="6">{t("staff.dashboard")}</Heading>
        <Text>{t("staff.welcome", { name: user?.name || "" })}</Text>
        <Button asChild>
          <Link to="/staff/scanner">{t("scanner.open")}</Link>
        </Button>
        <Button asChild variant="soft">
          <Link to="/staff/walk-ins">{t("walkIn.open")}</Link>
        </Button>
      </Card>
    </Container>
  );
};

export default StaffDashboardPage;
