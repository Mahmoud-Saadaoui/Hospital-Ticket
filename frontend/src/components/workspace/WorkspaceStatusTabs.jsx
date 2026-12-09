import { Button, Flex } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { WORKSPACE_STATUSES } from "../../utils/workspace";

// One button per status with its count; "" means every status.
function WorkspaceStatusTabs({ counts = {}, value, onChange }) {
  const { t } = useTranslation();
  const tabs = [
    { key: "", label: t("workspace.allStatuses"), count: counts.total ?? 0 },
    ...WORKSPACE_STATUSES.map((status) => ({
      key: status,
      label: t(`appointment.status.${status}`),
      count: counts[status] ?? 0,
    })),
  ];

  return (
    <Flex gap="2" wrap="wrap" role="group" aria-label={t("workspace.statusFilter")}>
      {tabs.map((tab) => (
        <Button
          key={tab.key || "all"}
          type="button"
          size="2"
          variant={value === tab.key ? "solid" : "soft"}
          aria-pressed={value === tab.key}
          onClick={() => onChange(tab.key)}
        >
          {tab.label} <span className="workspace-count">{tab.count}</span>
        </Button>
      ))}
    </Flex>
  );
}

export default WorkspaceStatusTabs;
