import { useState } from "react";
import { Button, Card, Flex, Heading, Text, TextField } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import {
  useCreateDoctorAbsence,
  useDeleteDoctorAbsence,
  useDoctorAbsences,
} from "../../hooks/useDoctors";
import { getClinicDateKey } from "../../utils/date";
import { getApiErrorMessage } from "../../utils/apiError";
import { formatDateKey, getUiLanguage } from "./scheduleUtils";

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REASON_LENGTH = 120;

const formatRange = (absence, language, t) =>
  absence.startDate === absence.endDate
    ? formatDateKey(absence.startDate, language)
    : t("doctorSchedule.absenceRange", {
        start: formatDateKey(absence.startDate, language),
        end: formatDateKey(absence.endDate, language),
      });

// A doctor's current and upcoming absences (clinic-local dates, inclusive),
// with add and remove.
const DoctorAbsenceList = ({ doctorId, onChanged }) => {
  const { t, i18n } = useTranslation();
  const language = getUiLanguage(i18n);
  const todayKey = getClinicDateKey(new Date());
  const [startDate, setStartDate] = useState(todayKey);
  const [endDate, setEndDate] = useState(todayKey);
  const [reason, setReason] = useState("");
  const [localError, setLocalError] = useState("");

  const absencesQuery = useDoctorAbsences(doctorId, { from: todayKey });
  const absences = absencesQuery.data?.data?.absences || [];
  const createMutation = useCreateDoctorAbsence(doctorId);
  const deleteMutation = useDeleteDoctorAbsence(doctorId);

  const resetMessages = () => {
    createMutation.reset();
    deleteMutation.reset();
    setLocalError("");
  };

  const add = async (event) => {
    event.preventDefault();
    resetMessages();
    if (!DATE_KEY_PATTERN.test(startDate) || !DATE_KEY_PATTERN.test(endDate)) {
      setLocalError(t("doctorSchedule.invalidDate"));
      return;
    }
    if (startDate > endDate) {
      setLocalError(t("doctorSchedule.endBeforeStart"));
      return;
    }
    try {
      const response = await createMutation.mutateAsync({
        startDate,
        endDate,
        reason: reason.trim(),
      });
      setReason("");
      onChanged?.(response?.data?.conflicts || []);
    } catch {
      // Shown from createMutation.error.
    }
  };

  const remove = async (absence) => {
    resetMessages();
    try {
      const response = await deleteMutation.mutateAsync(absence.id);
      onChanged?.(response?.data?.conflicts || []);
    } catch {
      // Shown from deleteMutation.error.
    }
  };

  const mutationError = createMutation.error || deleteMutation.error;
  const error =
    localError ||
    (mutationError && getApiErrorMessage(mutationError, t("common.error"), t)) ||
    (absencesQuery.isError && getApiErrorMessage(absencesQuery.error, t("common.error"), t));

  return (
    <Card mt="5">
      <Heading size="4" as="h2" mb="1">
        {t("doctorSchedule.absencesTitle")}
      </Heading>
      <Text as="p" size="2" color="gray" mb="3">
        {t("doctorSchedule.absencesHint")}
      </Text>

      <form onSubmit={add} noValidate>
        <fieldset className="form-reset responsive-form" disabled={createMutation.isPending}>
          <Text as="label" className="form-field" size="2" weight="medium">
            {t("doctorSchedule.absenceStart")}
            <TextField.Root
              type="date"
              dir="ltr"
              value={startDate}
              onChange={(event) => {
                const value = event.target.value;
                setStartDate(value);
                if (DATE_KEY_PATTERN.test(value) && endDate < value) setEndDate(value);
              }}
            />
          </Text>
          <Text as="label" className="form-field" size="2" weight="medium">
            {t("doctorSchedule.absenceEnd")}
            <TextField.Root
              type="date"
              dir="ltr"
              value={endDate}
              min={startDate}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </Text>
          <Text as="label" className="form-field form-field--full" size="2" weight="medium">
            {t("doctorSchedule.absenceReason")}
            <TextField.Root
              value={reason}
              maxLength={MAX_REASON_LENGTH}
              placeholder={t("doctorSchedule.absenceReasonPlaceholder")}
              onChange={(event) => setReason(event.target.value)}
            />
          </Text>
          <Flex className="form-field--full">
            <Button type="submit" loading={createMutation.isPending}>
              {t("doctorSchedule.addAbsence")}
            </Button>
          </Flex>
        </fieldset>
      </form>

      {error && (
        <Text as="p" color="red" role="alert" mt="3">
          {error}
        </Text>
      )}

      <Heading size="3" as="h3" mt="4" mb="2">
        {t("doctorSchedule.upcomingAbsences")}
      </Heading>
      {absencesQuery.isPending ? (
        <Text color="gray">{t("common.loading")}</Text>
      ) : absences.length === 0 ? (
        <Text color="gray">{t("doctorSchedule.noAbsences")}</Text>
      ) : (
        <ul className="closure-list" data-testid="absence-list">
          {absences.map((absence) => {
            const range = formatRange(absence, language, t);
            return (
              <li key={absence.id} className="closure-list__item">
                <Text>
                  {range}
                  {absence.reason && <Text color="gray"> · {absence.reason}</Text>}
                </Text>
                <Button
                  type="button"
                  color="red"
                  variant="soft"
                  size="1"
                  disabled={deleteMutation.isPending}
                  aria-label={t("doctorSchedule.removeAbsence", { range })}
                  onClick={() => remove(absence)}
                >
                  {t("common.delete")}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};

export default DoctorAbsenceList;
