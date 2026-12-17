import { Fragment, useEffect, useRef } from "react";
import { Badge, Button, DropdownMenu, IconButton } from "@radix-ui/themes";
import { DotsHorizontalIcon } from "@radix-ui/react-icons";
import { useTranslation } from "react-i18next";
import { getStatusColor } from "../../utils/appointmentStatus";
import { formatDateTime, formatTime } from "../../utils/date";
import { getSpecialtyDisplayName } from "../../utils/specialtyUi";
import { getNowIndex, getRowActions } from "../../utils/workspace";

// T57: one primary button by status; the other actions live in the "⋯" menu.
function RowActions({ appointment, busy, canBookAgain, onAction }) {
  const { t } = useTranslation();
  const actions = getRowActions(appointment);
  const act = (type) => () => onAction(type, appointment);
  // T58: a search result can start a new walk-in booking for the same profile.
  const bookAgain = canBookAgain && Boolean(appointment.patient?.profileId);
  const hasMenu = bookAgain || actions.print || actions.resend || actions.cancel;

  return (
    <div className="workspace-actions">
      {actions.checkIn && (
        <Button size="2" disabled={busy} onClick={act("checkIn")}>
          {t("workspace.checkIn")}
        </Button>
      )}
      {actions.complete && (
        <Button size="2" disabled={busy} onClick={act("complete")}>
          {t("workspace.complete")}
        </Button>
      )}
      {hasMenu && (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <IconButton
              variant="ghost"
              color="gray"
              disabled={busy}
              aria-label={t("workspace.moreActions", { name: appointment.patient?.name || "" })}
            >
              <DotsHorizontalIcon aria-hidden="true" />
            </IconButton>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end">
            <DropdownMenu.Label>
              {t("workspace.code")}&nbsp;<bdi dir="ltr">{appointment.barcodeToken}</bdi>
            </DropdownMenu.Label>
            {bookAgain && (
              <DropdownMenu.Item onSelect={act("newAppointment")}>
                {t("workspace.newAppointment")}
              </DropdownMenu.Item>
            )}
            {actions.print && (
              <DropdownMenu.Item onSelect={act("print")}>{t("workspace.print")}</DropdownMenu.Item>
            )}
            {actions.resend && (
              <DropdownMenu.Item onSelect={act("resend")}>{t("workspace.resend")}</DropdownMenu.Item>
            )}
            {actions.cancel && (
              <>
                <DropdownMenu.Separator />
                <DropdownMenu.Item color="red" onSelect={act("cancel")}>
                  {t("workspace.cancel")}
                </DropdownMenu.Item>
              </>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      )}
    </div>
  );
}

function WorkspaceTable({
  appointments,
  showSpecialty,
  timeOnly,
  showNow,
  pendingId,
  highlightId,
  canBookAgain,
  onAction,
}) {
  const { t, i18n } = useTranslation();
  const highlightRef = useRef(null);
  const highlightShown = appointments.some((appointment) => appointment._id === highlightId);

  // T58: bring a just-booked row into view once the refetched list contains it.
  useEffect(() => {
    if (highlightShown) highlightRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [highlightShown]);
  const locale = i18n.language;
  const columns = {
    date: timeOnly ? t("workspace.time") : t("admin.appointmentDateTime"),
    patient: t("admin.appointmentPatient"),
    doctor: t("admin.appointmentDoctor"),
    ...(showSpecialty ? { specialty: t("doctor.specialty") } : {}),
    status: t("appointment.status.label"),
    actions: t("workspace.actions"),
  };
  const columnCount = Object.keys(columns).length;
  const now = new Date();
  const nowIndex = showNow ? getNowIndex(appointments, now) : -1;
  const nowRow = (
    <tr className="workspace-now">
      <td colSpan={columnCount}>
        <span className="workspace-now__label">
          {t("workspace.now", { time: formatTime(now, locale) })}
        </span>
      </td>
    </tr>
  );

  return (
    <div className="admin-appointment-table-wrapper">
      <table className="admin-appointment-table workspace-table">
        <thead>
          <tr>
            {Object.entries(columns).map(([key, label]) => (
              <th key={key} scope="col" className={key === "actions" ? "workspace-table__actions" : undefined}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {appointments.map((appointment, index) => (
            <Fragment key={appointment._id}>
              {index === nowIndex && nowRow}
              <tr
                ref={appointment._id === highlightId ? highlightRef : undefined}
                className={appointment._id === highlightId ? "workspace-row--new" : undefined}
              >
                <td data-label={columns.date} className="workspace-table__time">
                  {timeOnly
                    ? formatTime(appointment.appointmentDate, locale)
                    : formatDateTime(appointment.appointmentDate, locale)}
                </td>
                <td data-label={columns.patient}>
                  <div className="workspace-table__patient">{appointment.patient?.name || "—"}</div>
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
                <td data-label={columns.actions} className="workspace-table__actions">
                  <RowActions
                    appointment={appointment}
                    busy={pendingId === appointment._id}
                    canBookAgain={canBookAgain}
                    onAction={onAction}
                  />
                </td>
              </tr>
            </Fragment>
          ))}
          {nowIndex === appointments.length && nowRow}
        </tbody>
      </table>
    </div>
  );
}

export default WorkspaceTable;
