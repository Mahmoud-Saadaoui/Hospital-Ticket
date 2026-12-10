import { useEffect, useRef, useState } from "react";
import { Heading, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useClinicHours } from "../../hooks/useClinic";
import { getApiErrorMessage } from "../../utils/apiError";
import LoadingState from "../../components/common/LoadingState";
import ErrorState from "../../components/common/ErrorState";
import WeeklyHoursForm from "../../components/schedule/WeeklyHoursForm";
import ClosureCalendar from "../../components/schedule/ClosureCalendar";
import ScheduleConflicts from "../../components/schedule/ScheduleConflicts";
import ScheduleConflictsPanel from "../../components/schedule/ScheduleConflictsPanel";

// T29: clinic weekly hours and closures. Each save returns the booked
// appointments that now conflict; the latest list is shown. Before any save,
// the current conflicts come from the server (T41). Both lists can cancel.
const AdminHoursPage = () => {
  const { t } = useTranslation();
  const hoursQuery = useClinicHours();
  const hours = hoursQuery.data?.data?.hours;
  const [conflicts, setConflicts] = useState(null);
  const conflictsRef = useRef(null);

  // The list sits at the top: bring it into view after each save.
  useEffect(() => {
    if (conflicts) conflictsRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }, [conflicts]);

  return (
    <section className="admin-hours page-container">
      <Heading size="7">{t("clinicHours.title")}</Heading>
      <Text color="gray">{t("clinicHours.description")}</Text>
      <div ref={conflictsRef}>
        {conflicts ? <ScheduleConflicts conflicts={conflicts} /> : <ScheduleConflictsPanel />}
      </div>
      {hoursQuery.isPending && <LoadingState />}
      {hoursQuery.isError && (
        <ErrorState message={getApiErrorMessage(hoursQuery.error, t("common.error"), t)} />
      )}
      {hours && <WeeklyHoursForm hours={hours} onSaved={setConflicts} />}
      <ClosureCalendar onChanged={setConflicts} />
    </section>
  );
};

export default AdminHoursPage;
