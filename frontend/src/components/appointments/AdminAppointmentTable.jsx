import { Badge } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { formatDateTime } from "../../utils/date";
import { getSpecialtyDisplayName } from "../../utils/specialtyUi";

const STATUS_COLORS = {
  booked: "blue",
  checked_in: "amber",
  completed: "green",
  cancelled: "gray",
  no_show: "red",
};

function AdminAppointmentTable({ appointments, locale }) {
  const { t, i18n } = useTranslation();
  const columns = {
    date: t("admin.appointmentDateTime"),
    patient: t("admin.appointmentPatient"),
    doctor: t("admin.appointmentDoctor"),
    specialty: t("doctor.specialty"),
    status: t("appointment.status.label"),
    code: t("admin.appointmentCode"),
  };

  return (
    <div className="admin-appointment-table-wrapper">
      <table className="admin-appointment-table">
        <thead>
          <tr>
            {Object.entries(columns).map(([key, label]) => (
              <th key={key} scope="col">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {appointments.map((appointment) => (
            <tr key={appointment._id}>
              <td data-label={columns.date}>
                {formatDateTime(appointment.appointmentDate, locale)}
              </td>
              <td data-label={columns.patient}>{appointment.patient?.name || "—"}</td>
              <td data-label={columns.doctor}>{appointment.doctor?.fullName || "—"}</td>
              <td data-label={columns.specialty}>
                {getSpecialtyDisplayName(appointment.specialty, i18n.language) || "—"}
              </td>
              <td data-label={columns.status}>
                <Badge color={STATUS_COLORS[appointment.status] || "gray"}>
                  {t(`appointment.status.${appointment.status}`)}
                </Badge>
              </td>
              <td data-label={columns.code}>
                <span dir="ltr" className="admin-appointment-table__barcode">
                  {appointment.barcode}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default AdminAppointmentTable;
