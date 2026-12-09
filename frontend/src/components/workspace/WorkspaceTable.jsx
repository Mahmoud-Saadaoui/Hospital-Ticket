import { Badge, Button, Flex } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { getStatusColor } from "../../utils/appointmentStatus";
import { formatDateTime, formatTime } from "../../utils/date";
import { getSpecialtyDisplayName } from "../../utils/specialtyUi";
import { getRowActions } from "../../utils/workspace";

function WorkspaceTable({ appointments, showSpecialty, timeOnly, pendingId, onAction }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const columns = {
    date: timeOnly ? t("workspace.time") : t("admin.appointmentDateTime"),
    patient: t("admin.appointmentPatient"),
    doctor: t("admin.appointmentDoctor"),
    ...(showSpecialty ? { specialty: t("doctor.specialty") } : {}),
    status: t("appointment.status.label"),
    code: t("admin.appointmentCode"),
    actions: t("workspace.actions"),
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
          {appointments.map((appointment) => {
            const actions = getRowActions(appointment);
            const busy = pendingId === appointment._id;
            const act = (type) => () => onAction(type, appointment);
            return (
              <tr key={appointment._id}>
                <td data-label={columns.date}>
                  {timeOnly
                    ? formatTime(appointment.appointmentDate, locale)
                    : formatDateTime(appointment.appointmentDate, locale)}
                </td>
                <td data-label={columns.patient}>
                  <div>{appointment.patient?.name || "—"}</div>
                  {appointment.patient?.phone && (
                    <small dir="ltr" className="workspace-phone">{appointment.patient.phone}</small>
                  )}
                </td>
                <td data-label={columns.doctor}>{appointment.doctor?.fullName || "—"}</td>
                {showSpecialty && (
                  <td data-label={columns.specialty}>
                    {getSpecialtyDisplayName(appointment.specialty, locale) || "—"}
                  </td>
                )}
                <td data-label={columns.status}>
                  <Badge color={getStatusColor(appointment.status)}>
                    {t(`appointment.status.${appointment.status}`)}
                  </Badge>
                </td>
                <td data-label={columns.code}>
                  <span dir="ltr" className="admin-appointment-table__barcode">
                    {appointment.barcodeToken}
                  </span>
                </td>
                <td data-label={columns.actions}>
                  <Flex gap="2" wrap="wrap">
                    {actions.checkIn && (
                      <Button size="1" disabled={busy} onClick={act("checkIn")}>
                        {t("workspace.checkIn")}
                      </Button>
                    )}
                    {actions.complete && (
                      <Button size="1" disabled={busy} onClick={act("complete")}>
                        {t("workspace.complete")}
                      </Button>
                    )}
                    {actions.print && (
                      <Button size="1" variant="soft" disabled={busy} onClick={act("print")}>
                        {t("workspace.print")}
                      </Button>
                    )}
                    {actions.resend && (
                      <Button size="1" variant="soft" disabled={busy} onClick={act("resend")}>
                        {t("workspace.resend")}
                      </Button>
                    )}
                    {actions.cancel && (
                      <Button size="1" variant="soft" color="red" disabled={busy} onClick={act("cancel")}>
                        {t("workspace.cancel")}
                      </Button>
                    )}
                  </Flex>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default WorkspaceTable;
