import { useEffect, useRef, useState } from "react";
import { Heading, Text } from "@radix-ui/themes";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useDoctor, useDoctorSchedule } from "../../hooks/useDoctors";
import { useClinicHours } from "../../hooks/useClinic";
import { getApiErrorMessage } from "../../utils/apiError";
import LoadingState from "../../components/common/LoadingState";
import ErrorState from "../../components/common/ErrorState";
import DoctorWeeklyScheduleForm from "../../components/schedule/DoctorWeeklyScheduleForm";
import DoctorAbsenceList from "../../components/schedule/DoctorAbsenceList";
import ScheduleConflicts from "../../components/schedule/ScheduleConflicts";
import ScheduleConflictsPanel from "../../components/schedule/ScheduleConflictsPanel";

// T31: one doctor's weekly intervals, slot-duration override and absences.
// Each save returns the doctor's booked appointments that now conflict; the
// latest list is shown. Before any save, this doctor's current conflicts come
// from the server (T41). Nothing is cancelled unless staff pick rows to cancel.
const AdminDoctorSchedulePage = () => {
  const { t } = useTranslation();
  const { id: doctorId } = useParams();
  const doctorQuery = useDoctor(doctorId);
  const scheduleQuery = useDoctorSchedule(doctorId);
  const hoursQuery = useClinicHours();
  const doctor = doctorQuery.data?.data?.doctor;
  const schedule = scheduleQuery.data?.data?.schedule;
  const clinicHours = hoursQuery.data?.data?.hours;
  const [conflicts, setConflicts] = useState(null);
  const conflictsRef = useRef(null);

  useEffect(() => {
    if (conflicts) conflictsRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }, [conflicts]);

  const loadError = scheduleQuery.error || hoursQuery.error;
  const isLoading = scheduleQuery.isPending || hoursQuery.isPending;

  return (
    <section className="admin-hours page-container">
      <Link className="admin-button admin-button--muted patients-back-link" to="/admin/doctors">
        <span className="rtl-flip" aria-hidden="true">‹</span> {t("doctorSchedule.back")}
      </Link>
      <Heading size="7">
        {doctor?.fullName
          ? t("doctorSchedule.titleFor", { name: doctor.fullName })
          : t("doctorSchedule.title")}
      </Heading>
      <Text color="gray">{t("doctorSchedule.description")}</Text>
      <div ref={conflictsRef}>
        {conflicts ? (
          <ScheduleConflicts conflicts={conflicts} hint={t("doctorSchedule.conflictsHint")} />
        ) : (
          <ScheduleConflictsPanel doctorId={doctorId} />
        )}
      </div>
      {isLoading && !loadError && <LoadingState />}
      {loadError && <ErrorState message={getApiErrorMessage(loadError, t("common.error"), t)} />}
      {schedule && clinicHours && (
        <DoctorWeeklyScheduleForm
          doctorId={doctorId}
          schedule={schedule}
          clinicHours={clinicHours}
          onSaved={setConflicts}
        />
      )}
      {!scheduleQuery.isError && <DoctorAbsenceList doctorId={doctorId} onChanged={setConflicts} />}
    </section>
  );
};

export default AdminDoctorSchedulePage;
