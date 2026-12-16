import { useTranslation } from "react-i18next";
import { WORKSPACE_STATUSES } from "../../utils/workspace";

// T57: one compact row of counters; clicking one filters by that status ("" = all).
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
    <div className="workspace-counters" role="group" aria-label={t("workspace.statusFilter")}>
      {tabs.map((tab) => (
        <button
          key={tab.key || "all"}
          type="button"
          className="workspace-counter"
          aria-pressed={value === tab.key}
          onClick={() => onChange(tab.key)}
        >
          {tab.label} <span className="workspace-count">{tab.count}</span>
        </button>
      ))}
    </div>
  );
}

export default WorkspaceStatusTabs;
