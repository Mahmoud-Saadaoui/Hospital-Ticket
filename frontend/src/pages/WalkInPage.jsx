import { useState } from "react";
import { Button, Card, Flex, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useSpecialties } from "../hooks/useSpecialties";
import { useDoctorsBySpecialty } from "../hooks/useDoctors";
import {
  MIN_SEARCH_LENGTH,
  useCheckPatientDuplicates,
  useCreateWalkIn,
  usePatientProfileSearch,
} from "../hooks/useWalkIn";
import useAuth from "../hooks/useAuth";
import { isSlotConflict, useRefreshAvailability } from "../hooks/useAvailability";
import SlotPicker from "../components/appointments/SlotPicker";
import { getApiErrorMessage } from "../utils/apiError";
import FormError from "../components/common/FormError";

const EMPTY_PATIENT = { firstName: "", lastName: "", phone: "", email: "" };

const profileLabel = (profile) =>
  [profile.firstName, profile.lastName].filter(Boolean).join(" ");

const ProfileRow = ({ profile, actionLabel, onAction }) => {
  const { t } = useTranslation();
  return (
    <li className="walk-in-profile">
      <Flex justify="between" align="center" gap="3" wrap="wrap">
        <span>
          <Text weight="bold">{profileLabel(profile)}</Text>
          {profile.phone && <Text color="gray"> · <bdi dir="ltr">{profile.phone}</bdi></Text>}
          {profile.hasAccount && <Text color="gray"> · {t("walkIn.hasAccount")}</Text>}
        </span>
        <Button type="button" variant="soft" onClick={() => onAction(profile)}>
          {actionLabel}
        </Button>
      </Flex>
    </li>
  );
};

const WalkInPage = () => {
  const { t } = useTranslation();
  const { user, hasRole } = useAuth();
  const specialtiesQuery = useSpecialties();
  const specialties = specialtiesQuery.data?.data?.specialties || [];
  const config = specialtiesQuery.data?.data?.config;
  const allowedSpecialties = hasRole("admin") || config?.specialtyMode === "single"
    ? specialties
    : specialties.filter((specialty) =>
        user?.specialtyIds?.includes(specialty._id)
      );

  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [isNewPatient, setIsNewPatient] = useState(false);
  const [patient, setPatient] = useState(EMPTY_PATIENT);
  const [duplicates, setDuplicates] = useState(null);
  const [booking, setBooking] = useState({ specialtyId: "", doctorId: "", date: "" });

  const selectedSpecialty =
    booking.specialtyId || config?.defaultSpecialtyId || allowedSpecialties[0]?._id;
  const doctorsQuery = useDoctorsBySpecialty(selectedSpecialty);
  const searchQuery = usePatientProfileSearch(searchTerm);
  const results = searchQuery.data?.data?.profiles || [];
  const checkMutation = useCheckPatientDuplicates();
  const createMutation = useCreateWalkIn();
  const refreshAvailability = useRefreshAvailability();
  const error = createMutation.error || checkMutation.error;

  const updatePatient = (name, value) => {
    setDuplicates(null);
    setPatient((current) => ({ ...current, [name]: value }));
  };
  // Changing the specialty or doctor drops the chosen slot (it belongs to one doctor).
  const updateBooking = (name, value) =>
    setBooking((current) => ({
      ...current,
      [name]: value,
      ...(name === "date" ? {} : { date: "" }),
      ...(name === "specialtyId" ? { doctorId: "" } : {}),
    }));

  const selectProfile = (profile) => {
    setSelectedProfile(profile);
    setIsNewPatient(false);
    setDuplicates(null);
  };

  const startNewPatient = () => {
    setSelectedProfile(null);
    setIsNewPatient(true);
    setDuplicates(null);
  };

  const resetPatient = () => {
    setSelectedProfile(null);
    setIsNewPatient(false);
    setPatient(EMPTY_PATIENT);
    setDuplicates(null);
  };

  const book = async () => {
    const patientFields = selectedProfile
      ? { patientProfileId: selectedProfile._id }
      : patient;
    await createMutation.mutateAsync({
      ...patientFields,
      doctorId: booking.doctorId,
      appointmentDate: booking.date,
    });
    setBooking((current) => ({ ...current, date: "" }));
    resetPatient();
  };

  const submit = async (event) => {
    event.preventDefault();
    createMutation.reset();
    checkMutation.reset();
    try {
      if (isNewPatient && duplicates === null) {
        const result = await checkMutation.mutateAsync(patient);
        const found = {
          profiles: result?.data?.possibleDuplicates || [],
          // T56: the email belongs to an account (the email itself is never returned).
          emailHasAccount: result?.data?.emailHasAccount === true,
        };
        setDuplicates(found);
        if (found.profiles.length > 0 || found.emailHasAccount) return;
      }
      await book();
    } catch (err) {
      // The error is shown from the mutation state.
      if (isSlotConflict(err)) {
        updateBooking("date", "");
        refreshAvailability(booking.doctorId);
      }
    }
  };

  const runSearch = (event) => {
    event.preventDefault();
    setSearchTerm(searchInput.trim());
  };

  const hasPatient = Boolean(selectedProfile) || isNewPatient;
  const awaitingConfirmation =
    isNewPatient && Boolean(duplicates?.profiles.length || duplicates?.emailHasAccount);

  return (
    <section className="page-container">
      <h1>{t("walkIn.title")}</h1>
      <p>{t("walkIn.description")}</p>

      {!hasPatient && (
        <Card>
          <form className="responsive-form" onSubmit={runSearch} role="search">
            <label>
              {t("walkIn.searchLabel")}
              <input
                type="search"
                value={searchInput}
                placeholder={t("walkIn.searchPlaceholder")}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </label>
            <Flex gap="3" wrap="wrap">
              <Button type="submit" disabled={searchInput.trim().length < MIN_SEARCH_LENGTH}>
                {t("walkIn.search")}
              </Button>
              <Button type="button" variant="outline" onClick={startNewPatient}>
                {t("walkIn.newPatient")}
              </Button>
            </Flex>
          </form>
          {searchQuery.isError && (
            <FormError>
              {getApiErrorMessage(searchQuery.error, t("common.error"), t)}
            </FormError>
          )}
          {searchQuery.isSuccess && results.length === 0 && (
            <Text as="p">{t("walkIn.noResults")}</Text>
          )}
          {results.length > 0 && (
            <ul className="walk-in-results" aria-label={t("walkIn.results")}>
              {results.map((profile) => (
                <ProfileRow
                  key={profile._id}
                  profile={profile}
                  actionLabel={t("walkIn.select")}
                  onAction={selectProfile}
                />
              ))}
            </ul>
          )}
        </Card>
      )}

      {hasPatient && (
        <Card>
          <form className="responsive-form" onSubmit={submit}>
            {selectedProfile ? (
              <Flex justify="between" align="center" gap="3" wrap="wrap">
                <Text>
                  {t("walkIn.selected")}: <Text weight="bold">{profileLabel(selectedProfile)}</Text>
                </Text>
                <Button type="button" variant="ghost" onClick={resetPatient}>
                  {t("walkIn.change")}
                </Button>
              </Flex>
            ) : (
              <>
                <Flex justify="end">
                  <Button type="button" variant="ghost" onClick={resetPatient}>
                    {t("walkIn.backToSearch")}
                  </Button>
                </Flex>
                <label>{t("walkIn.firstName")}<input required value={patient.firstName} onChange={(e) => updatePatient("firstName", e.target.value)} /></label>
                <label>{t("walkIn.lastName")}<input value={patient.lastName} onChange={(e) => updatePatient("lastName", e.target.value)} /></label>
                <label>{t("walkIn.phone")}<input type="tel" dir="ltr" value={patient.phone} onChange={(e) => updatePatient("phone", e.target.value)} /></label>
                <label>{t("walkIn.email")}<input type="email" dir="ltr" value={patient.email} onChange={(e) => updatePatient("email", e.target.value)} /></label>
              </>
            )}
            {config?.specialtyMode !== "single" && (
              <label>{t("walkIn.specialty")}
                <select value={selectedSpecialty || ""} onChange={(e) => updateBooking("specialtyId", e.target.value)} required>
                  {allowedSpecialties.map((specialty) => <option key={specialty._id} value={specialty._id}>{specialty.localizedName || specialty.name?.en}</option>)}
                </select>
              </label>
            )}
            <label>{t("walkIn.doctor")}
              <select value={booking.doctorId} onChange={(e) => updateBooking("doctorId", e.target.value)} required>
                <option value="">{t("walkIn.chooseDoctor")}</option>
                {(doctorsQuery.data?.data?.doctors || []).map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>{doctor.fullName}</option>
                ))}
              </select>
            </label>
            <SlotPicker
              key={booking.doctorId}
              doctorId={booking.doctorId}
              value={booking.date}
              onChange={(slot) => updateBooking("date", slot)}
            />

            {awaitingConfirmation && (
              <div role="alert" className="walk-in-duplicates">
                {duplicates.emailHasAccount && (
                  <Text as="p" color="orange">{t("walkIn.emailHasAccount")}</Text>
                )}
                {duplicates.profiles.length > 0 && (
                  <Text as="p" color="orange">{t("walkIn.duplicateWarning")}</Text>
                )}
                <ul>
                  {duplicates.profiles.map((profile) => (
                    <ProfileRow
                      key={profile._id}
                      profile={profile}
                      actionLabel={t("walkIn.useExisting")}
                      onAction={selectProfile}
                    />
                  ))}
                </ul>
              </div>
            )}
            <Button
              type="submit"
              color={awaitingConfirmation ? "orange" : undefined}
              disabled={createMutation.isPending || checkMutation.isPending || !booking.date}
            >
              {awaitingConfirmation
                ? t("walkIn.createAnyway")
                : selectedProfile
                  ? t("walkIn.bookExisting")
                  : t("walkIn.book")}
            </Button>
          </form>
        </Card>
      )}

      {error && <FormError>{getApiErrorMessage(error, t("common.error"), t)}</FormError>}
      {createMutation.isSuccess && <Text color="green" role="status">{t("walkIn.success")}</Text>}
    </section>
  );
};

export default WalkInPage;
