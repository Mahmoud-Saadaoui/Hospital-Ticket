import { Button, IconButton, Text } from "@radix-ui/themes";
import { ChevronLeftIcon, ChevronRightIcon, Cross2Icon } from "@radix-ui/react-icons";
import { useTranslation } from "react-i18next";
import { addDaysToDateKey, clinicLocalToUtc, formatDate } from "../../utils/date";
import { getSpecialtyDisplayName } from "../../utils/specialtyUi";

/**
 * T57: the day bar. In the day view it shows the day (previous / next / today and
 * a date input); during a search it shows "Results for « … »" instead. The
 * specialty (multi mode only) and doctor selects apply to both.
 */
function WorkspaceFilters({
  filters,
  onChange,
  today,
  onClearSearch,
  specialties = [],
  showSpecialty,
  doctors = [],
  doctorsEnabled,
}) {
  const { t, i18n } = useTranslation();
  const searching = Boolean(filters.q);
  const goTo = (date) => date && onChange({ date });
  const dayLabel = filters.date
    ? formatDate(clinicLocalToUtc(filters.date, 12), i18n.language, { dateStyle: "full" })
    : "";

  return (
    <div className="workspace-bar">
      {searching ? (
        <div className="workspace-bar__day" role="status">
          <Text weight="bold" className="workspace-bar__title">
            {t("workspace.resultsFor", { q: filters.q })}
          </Text>
          <Button type="button" variant="soft" size="2" onClick={onClearSearch}>
            <Cross2Icon aria-hidden="true" /> {t("workspace.clearSearch")}
          </Button>
        </div>
      ) : (
        <div className="workspace-bar__day">
          <IconButton
            type="button"
            variant="soft"
            aria-label={t("workspace.previousDay")}
            onClick={() => goTo(addDaysToDateKey(filters.date, -1))}
          >
            <ChevronLeftIcon className="rtl-flip" aria-hidden="true" />
          </IconButton>
          <Text weight="bold" className="workspace-bar__title">{dayLabel}</Text>
          <IconButton
            type="button"
            variant="soft"
            aria-label={t("workspace.nextDay")}
            onClick={() => goTo(addDaysToDateKey(filters.date, 1))}
          >
            <ChevronRightIcon className="rtl-flip" aria-hidden="true" />
          </IconButton>
          {filters.date !== today && (
            <Button type="button" variant="soft" onClick={() => goTo(today)}>
              {t("workspace.today")}
            </Button>
          )}
          <input
            type="date"
            className="workspace-bar__date"
            aria-label={t("workspace.date")}
            value={filters.date}
            onChange={(event) => goTo(event.target.value)}
          />
        </div>
      )}

      <div className="workspace-bar__filters">
        {showSpecialty && (
          <select
            aria-label={t("workspace.specialty")}
            value={filters.specialtyId}
            onChange={(event) => onChange({ specialtyId: event.target.value, doctorId: "" })}
          >
            <option value="">{t("workspace.allSpecialties")}</option>
            {specialties.map((specialty) => (
              <option key={specialty._id} value={specialty._id}>
                {getSpecialtyDisplayName(specialty, i18n.language)}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label={t("workspace.doctor")}
          value={filters.doctorId}
          disabled={!doctorsEnabled}
          onChange={(event) => onChange({ doctorId: event.target.value })}
        >
          <option value="">{t("workspace.allDoctors")}</option>
          {doctors.map((doctor) => (
            <option key={doctor.id} value={doctor.id}>
              {doctor.fullName}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export default WorkspaceFilters;
