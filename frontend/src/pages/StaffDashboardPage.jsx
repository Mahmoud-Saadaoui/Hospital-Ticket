import { Container, Heading, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import useAuth from "../hooks/useAuth";
import Workspace from "../components/workspace/Workspace";
import ScheduleConflictsPanel from "../components/schedule/ScheduleConflictsPanel";

const StaffDashboardPage = () => {
  const { t } = useTranslation();
  const { user } = useAuth();

  return (
    <Container size="4" py="6" px="3">
      <Heading size="6">{t("staff.dashboard")}</Heading>
      <Text as="p" color="gray" mb="4">
        {t("staff.welcome", { name: user?.name || "" })}
      </Text>
      <Workspace />
      <ScheduleConflictsPanel />
    </Container>
  );
};

export default StaffDashboardPage;
