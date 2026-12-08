import { useState } from "react";
import { Button, Flex, Text, TextField } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { getSpecialtyDisplayName } from "../../utils/specialtyUi";

// Date, specialty, doctor and search filters. The specialty select is hidden
// when the clinic runs in single-specialty mode.
function WorkspaceFilters({
  filters,
  onChange,
  onToday,
  specialties = [],
  showSpecialty,
  doctors = [],
  doctorsEnabled,
}) {
  const { t, i18n } = useTranslation();
  const [search, setSearch] = useState(filters.q || "");

  const submitSearch = (event) => {
    event.preventDefault();
    onChange({ q: search.trim() });
  };

  return (
    <Flex direction="column" gap="3" className="workspace-filters">
      <Flex gap="3" wrap="wrap" align="end">
        <Text as="label" size="2" className="form-field">
          {t("workspace.date")}
          <input
            type="date"
            value={filters.date}
            onChange={(event) => onChange({ date: event.target.value })}
          />
        </Text>
        <Button type="button" variant="soft" onClick={onToday}>
          {t("workspace.today")}
        </Button>
        {showSpecialty && (
          <Text as="label" size="2" className="form-field">
            {t("workspace.specialty")}
            <select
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
          </Text>
        )}
        <Text as="label" size="2" className="form-field">
          {t("workspace.doctor")}
          <select
            value={filters.doctorId}
            disabled={!doctorsEnabled}
            onChange={(event) => onChange({ doctorId: event.target.value })}
          >
            <option value="">{t("workspace.allDoctors")}</option>
            {doctors.map((doctor) => (
              <option key={doctor._id} value={doctor._id}>
                {doctor.fullName}
              </option>
            ))}
          </select>
        </Text>
      </Flex>
      <form onSubmit={submitSearch} role="search">
        <Flex gap="2" align="end" wrap="wrap">
          <Text as="label" size="2" className="form-field workspace-filters__search">
            {t("workspace.search")}
            <TextField.Root
              value={search}
              placeholder={t("workspace.searchPlaceholder")}
              onChange={(event) => setSearch(event.target.value)}
            />
          </Text>
          <Button type="submit">{t("workspace.searchSubmit")}</Button>
        </Flex>
      </form>
    </Flex>
  );
}

export default WorkspaceFilters;
