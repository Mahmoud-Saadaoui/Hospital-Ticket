import { useTranslation } from "react-i18next";
import { useScheduleConflicts } from "../../hooks/useWorkspace";
import { getApiErrorMessage } from "../../utils/apiError";
import ErrorState from "../common/ErrorState";
import ScheduleConflicts from "./ScheduleConflicts";

const PANEL_LIMIT = 100;

// API row -> ScheduleConflicts row.
const toRow = (item) => ({
  appointmentId: String(item._id),
  appointmentDateUtc: item.appointmentDate,
  status: item.status,
  reason: item.conflictReason,
  patientName: item.patient?.name || null,
  doctorName: item.doctor?.fullName || null,
});

// T41: every upcoming appointment that the current rules no longer allow,
// fetched from the server, so it stays visible after leaving the schedule
// pages. Hidden when there is none.
const ScheduleConflictsPanel = ({ doctorId }) => {
  const { t } = useTranslation();
  const query = useScheduleConflicts({ doctorId, limit: PANEL_LIMIT });

  if (query.isError) {
    return <ErrorState message={getApiErrorMessage(query.error, t("common.error"), t)} />;
  }
  if (!query.data) return null;

  const items = query.data.data?.items || [];
  const total = query.data.data?.pagination?.total ?? items.length;
  return (
    <ScheduleConflicts
      conflicts={items.map(toRow)}
      title={t("conflicts.panelTitle", { count: total })}
      hint={t("conflicts.panelHint")}
      hideWhenEmpty
    />
  );
};

export default ScheduleConflictsPanel;
