import { useMemo, useState } from "react";
import { Button, Callout, Dialog, Flex, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useCompleteAppointment } from "../../hooks/useAppointments";
import { useDoctorsBySpecialty } from "../../hooks/useDoctors";
import { usePrintAppointment } from "../../hooks/usePrint";
import { useResendTicket } from "../../hooks/useTicket";
import { getApiErrorMessage } from "../../utils/apiError";
// Until T34 delivers availability, slots come from the local generator.
import { getAppointmentSlots } from "../../utils/appointmentSlots";
import { formatDateTime, getClinicDateKey } from "../../utils/date";
import PrintableTicket from "./PrintableTicket";

const DOCTOR_OPTIONS_LIMIT = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

const tomorrow = () => getClinicDateKey(new Date(Date.now() + DAY_MS));

/**
 * Completes a checked-in visit, optionally booking a follow-up in the same call.
 * `appointment` is { id, patientName, doctorId, specialtyId }. Mount it only while open.
 * The backend checks the scope of both the visit and the follow-up doctor.
 */
function CompleteDialog({ appointment, onClose, onCompleted }) {
  const { t, i18n } = useTranslation();
  const [withFollowUp, setWithFollowUp] = useState(false);
  const [doctorId, setDoctorId] = useState("");
  const [date, setDate] = useState(tomorrow);
  const [slot, setSlot] = useState("");
  const [followUp, setFollowUp] = useState(null);
  const [notice, setNotice] = useState(null);
  const [printPayload, setPrintPayload] = useState(null);

  const completeMutation = useCompleteAppointment();
  const printMutation = usePrintAppointment();
  const resendMutation = useResendTicket();
  const doctorsQuery = useDoctorsBySpecialty(
    appointment?.specialtyId || null,
    1,
    DOCTOR_OPTIONS_LIMIT
  );
  const doctors = (doctorsQuery.data?.data?.doctors || []).filter(
    (doctor) => doctor.status !== "suspended"
  );
  const selectedDoctorId = doctorId || appointment?.doctorId || "";
  const slots = useMemo(
    () => (date ? getAppointmentSlots(date, new Date(), i18n.language) : []),
    [date, i18n.language]
  );

  const errorText = (error) => getApiErrorMessage(error, t("common.error"), t);

  // The parent mounts the dialog per target, so closing discards its state.
  const close = () => onClose();

  const submit = async (event) => {
    event.preventDefault();
    setNotice(null);
    try {
      const response = await completeMutation.mutateAsync({
        appointmentId: appointment.id,
        followUp: withFollowUp ? { doctorId: selectedDoctorId, date: slot } : null,
      });
      const booked = response?.data?.followUp || null;
      onCompleted?.(response?.data);
      if (booked) {
        setFollowUp(booked);
      } else {
        close();
      }
    } catch {
      // The error is shown from completeMutation.error.
    }
  };

  const print = async () => {
    setNotice(null);
    try {
      const response = await printMutation.mutateAsync({
        appointmentId: followUp.id,
        reason: "Follow-up print",
      });
      setPrintPayload(response?.data?.print || null);
      window.setTimeout(() => window.print(), 0);
    } catch (error) {
      setNotice({ color: "red", text: errorText(error) });
    }
  };

  const resend = async () => {
    setNotice(null);
    try {
      await resendMutation.mutateAsync(followUp.id);
      setNotice({ color: "green", text: t("workspace.resent") });
    } catch (error) {
      setNotice({ color: "red", text: errorText(error) });
    }
  };

  const followUpDoctorName =
    doctors.find((doctor) => String(doctor._id) === String(followUp?.doctorId))?.fullName || "—";
  const followUpIncomplete = withFollowUp && (!selectedDoctorId || !slot);

  return (
    <Dialog.Root open={Boolean(appointment)} onOpenChange={(open) => !open && close()}>
      <Dialog.Content maxWidth="480px">
        <Dialog.Title>
          {followUp ? t("complete.followUpBookedTitle") : t("complete.title")}
        </Dialog.Title>
        <Dialog.Description size="2" mb="3">
          {appointment?.patientName || "—"}
        </Dialog.Description>

        {followUp ? (
          <Flex direction="column" gap="3" aria-label={t("complete.followUpTicket")}>
            <dl className="scan-result__details">
              <dt>{t("scanner.dateTime")}</dt>
              <dd>{formatDateTime(followUp.appointmentDate, i18n.language) || "—"}</dd>
              <dt>{t("scanner.doctor")}</dt>
              <dd>{followUpDoctorName}</dd>
            </dl>
            {notice && (
              <Callout.Root color={notice.color} role={notice.color === "red" ? "alert" : "status"}>
                <Callout.Text>{notice.text}</Callout.Text>
              </Callout.Root>
            )}
            <Flex gap="2" justify="end" wrap="wrap">
              <Button type="button" variant="soft" onClick={print} disabled={printMutation.isPending}>
                {t("workspace.print")}
              </Button>
              <Button type="button" variant="soft" onClick={resend} disabled={resendMutation.isPending}>
                {t("workspace.resend")}
              </Button>
              <Button type="button" onClick={close}>
                {t("complete.done")}
              </Button>
            </Flex>
            <PrintableTicket payload={printPayload} />
          </Flex>
        ) : (
          <form className="form-stack" onSubmit={submit}>
            <Text as="label" size="2" weight="medium">
              <Flex gap="2" align="center">
                <input
                  type="checkbox"
                  checked={withFollowUp}
                  onChange={(event) => setWithFollowUp(event.target.checked)}
                />
                {t("complete.bookFollowUp")}
              </Flex>
            </Text>

            {withFollowUp && (
              <Flex direction="column" gap="3" mt="3">
                <Text as="label" size="2" className="form-field">
                  {t("workspace.doctor")}
                  <select
                    value={selectedDoctorId}
                    required
                    onChange={(event) => setDoctorId(event.target.value)}
                  >
                    <option value="">{t("walkIn.chooseDoctor")}</option>
                    {doctors.map((doctor) => (
                      <option key={doctor._id} value={doctor._id}>
                        {doctor.fullName}
                      </option>
                    ))}
                  </select>
                </Text>
                <Text as="label" size="2" className="form-field">
                  {t("appointment.date")}
                  <input
                    type="date"
                    value={date}
                    min={getClinicDateKey(new Date())}
                    required
                    onChange={(event) => {
                      setDate(event.target.value);
                      setSlot("");
                    }}
                  />
                </Text>
                <Flex direction="column" gap="2" role="group" aria-label={t("appointment.time")}>
                  <Text size="2">{t("appointment.time")}</Text>
                  <div className="responsive-grid">
                    {slots.map((item) => (
                      <Button
                        key={item.value}
                        type="button"
                        size="1"
                        variant={slot === item.value ? "solid" : "soft"}
                        aria-pressed={slot === item.value}
                        onClick={() => setSlot(item.value)}
                      >
                        {item.label}
                      </Button>
                    ))}
                  </div>
                  {slots.length === 0 && (
                    <Text size="2" color="gray">{t("appointment.invalidTime")}</Text>
                  )}
                </Flex>
              </Flex>
            )}

            {completeMutation.isError && (
              <Callout.Root color="red" role="alert" mt="3">
                <Callout.Text>{errorText(completeMutation.error)}</Callout.Text>
              </Callout.Root>
            )}
            <Flex gap="2" justify="end" mt="3">
              <Button type="button" variant="soft" color="gray" onClick={close}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={completeMutation.isPending || followUpIncomplete}>
                {t("complete.submit")}
              </Button>
            </Flex>
          </form>
        )}
      </Dialog.Content>
    </Dialog.Root>
  );
}

export default CompleteDialog;
