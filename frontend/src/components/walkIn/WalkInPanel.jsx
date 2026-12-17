import { useEffect, useState } from "react";
import { Button, Dialog, Flex, IconButton, Text, TextField } from "@radix-ui/themes";
import { Cross2Icon, MagnifyingGlassIcon, PlusIcon } from "@radix-ui/react-icons";
import { useTranslation } from "react-i18next";
import { useSpecialties } from "../../hooks/useSpecialties";
import { useDoctorsBySpecialty } from "../../hooks/useDoctors";
import {
  MIN_SEARCH_LENGTH,
  useCheckPatientDuplicates,
  useCreateWalkIn,
  usePatientProfileSearch,
} from "../../hooks/useWalkIn";
import useAuth from "../../hooks/useAuth";
import { isSlotConflict, useRefreshAvailability } from "../../hooks/useAvailability";
import SlotPicker from "../appointments/SlotPicker";
import FormError from "../common/FormError";
import { getApiErrorMessage } from "../../utils/apiError";
import { formatTime } from "../../utils/date";

const EMPTY_PATIENT = { firstName: "", lastName: "", phone: "", email: "" };
const SEARCH_DEBOUNCE_MS = 300;
const PHONE_LIKE = /^[\d\s+().-]+$/;

// Search results carry first/last names; a workspace row only carries `name`.
const profileLabel = (profile) =>
  [profile.firstName, profile.lastName].filter(Boolean).join(" ") || profile.name || "";

// "+ New patient « … »": digits go to the phone, text to the first name.
const prefillFrom = (text) => {
  const value = text.trim();
  if (!value) return EMPTY_PATIENT;
  return PHONE_LIKE.test(value) && /\d/.test(value)
    ? { ...EMPTY_PATIENT, phone: value }
    : { ...EMPTY_PATIENT, firstName: value };
};

const ProfileRow = ({ profile, actionLabel, onAction }) => {
  const { t } = useTranslation();
  return (
    <li className="walk-in-profile">
      <span className="walk-in-profile__text">
        <Text weight="bold">{profileLabel(profile)}</Text>
        {profile.phone && <Text color="gray"> · <bdi dir="ltr">{profile.phone}</bdi></Text>}
        {profile.hasAccount && <Text color="gray"> · {t("walkIn.hasAccount")}</Text>}
      </span>
      <Button type="button" size="2" variant="soft" onClick={() => onAction(profile)}>
        {actionLabel}
      </Button>
    </li>
  );
};

const Field = ({ label, hint, children }) => (
  <label className="walk-in-field">
    <span className="walk-in-field__label">
      {label}
      {hint && <span className="walk-in-field__hint"> ({hint})</span>}
    </span>
    {children}
  </label>
);

/**
 * T58: walk-in booking in a side sheet over the day list.
 * One patient field finds a profile or starts a new one; then doctor, slot, one submit.
 * Mounted only while open, so every opening starts clean.
 */
function WalkInPanel({ initialProfile = null, onClose, onBooked }) {
  const { t, i18n } = useTranslation();
  const { user, hasRole } = useAuth();
  const specialtiesQuery = useSpecialties();
  const specialties = specialtiesQuery.data?.data?.specialties || [];
  const config = specialtiesQuery.data?.data?.config;
  const allowedSpecialties = hasRole("admin") || config?.specialtyMode === "single"
    ? specialties
    : specialties.filter((specialty) => user?.specialtyIds?.includes(specialty._id));

  const [searchText, setSearchText] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedProfile, setSelectedProfile] = useState(initialProfile);
  const [isNewPatient, setIsNewPatient] = useState(false);
  const [patient, setPatient] = useState(EMPTY_PATIENT);
  const [duplicates, setDuplicates] = useState(null);
  const [booking, setBooking] = useState({ specialtyId: "", doctorId: "", date: "" });

  const selectedSpecialty =
    booking.specialtyId || config?.defaultSpecialtyId || allowedSpecialties[0]?._id;
  const doctorsQuery = useDoctorsBySpecialty(selectedSpecialty);
  const doctors = doctorsQuery.data?.data?.doctors || [];
  const searchQuery = usePatientProfileSearch(searchTerm);
  const results = searchQuery.data?.data?.profiles || [];
  const checkMutation = useCheckPatientDuplicates();
  const createMutation = useCreateWalkIn();
  const refreshAvailability = useRefreshAvailability();
  const error = createMutation.error || checkMutation.error;

  // Search as you type, debounced; below the minimum length nothing is searched.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const value = searchText.trim();
      setSearchTerm(value.length >= MIN_SEARCH_LENGTH ? value : "");
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchText]);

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
    setPatient(prefillFrom(searchText));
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
    const result = await createMutation.mutateAsync({
      ...patientFields,
      doctorId: booking.doctorId,
      appointmentDate: booking.date,
    });
    onBooked?.(result?.data?.appointment || null);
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

  const hasPatient = Boolean(selectedProfile) || isNewPatient;
  const awaitingConfirmation =
    isNewPatient && Boolean(duplicates?.profiles.length || duplicates?.emailHasAccount);
  const typed = searchText.trim();

  // "Book Ahmed · 09:30 · Dr …": each part appears once it is known.
  const patientName = selectedProfile
    ? profileLabel(selectedProfile)
    : [patient.firstName, patient.lastName].filter(Boolean).join(" ");
  const doctorName = doctors.find((doctor) => doctor.id === booking.doctorId)?.fullName;
  const summary = [
    patientName,
    booking.date && formatTime(booking.date, i18n.language),
    doctorName,
  ].filter(Boolean).join(" · ");
  const submitVerb = awaitingConfirmation
    ? t("walkIn.createAnyway")
    : selectedProfile
      ? t("walkIn.bookExisting")
      : t("walkIn.book");
  const submitLabel = summary ? `${submitVerb} ${summary}` : submitVerb;

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Content
        className="walk-in-sheet"
        maxWidth={{ initial: "none", md: "36rem" }}
        aria-describedby={undefined}
      >
        <div className="walk-in-sheet__head">
          <Dialog.Title mb="0">{t("walkIn.title")}</Dialog.Title>
          <Dialog.Close>
            <IconButton type="button" variant="ghost" color="gray" aria-label={t("common.close")}>
              <Cross2Icon aria-hidden="true" />
            </IconButton>
          </Dialog.Close>
        </div>

        <form className="walk-in-form" onSubmit={submit}>
          <section className="walk-in-step">
            {selectedProfile && (
              <div className="walk-in-chip">
                <span>
                  <Text weight="bold">{profileLabel(selectedProfile)}</Text>
                  {selectedProfile.phone && (
                    <Text color="gray"> · <bdi dir="ltr">{selectedProfile.phone}</bdi></Text>
                  )}
                </span>
                <IconButton
                  type="button"
                  size="1"
                  variant="ghost"
                  color="gray"
                  radius="full"
                  aria-label={t("walkIn.removePatient", { name: profileLabel(selectedProfile) })}
                  onClick={resetPatient}
                >
                  <Cross2Icon aria-hidden="true" />
                </IconButton>
              </div>
            )}

            {!hasPatient && (
              <>
                <Field label={t("walkIn.patient")}>
                  <TextField.Root
                    size="3"
                    type="search"
                    autoFocus
                    value={searchText}
                    placeholder={t("walkIn.searchPlaceholder")}
                    onChange={(event) => setSearchText(event.target.value)}
                    onKeyDown={(event) => {
                      // Enter in the search field must not submit the booking form.
                      if (event.key === "Enter") event.preventDefault();
                    }}
                  >
                    <TextField.Slot>
                      <MagnifyingGlassIcon aria-hidden="true" />
                    </TextField.Slot>
                  </TextField.Root>
                </Field>
                {searchQuery.isError && (
                  <FormError>{getApiErrorMessage(searchQuery.error, t("common.error"), t)}</FormError>
                )}
                {searchTerm && searchQuery.isSuccess && results.length === 0 && (
                  <Text as="p" size="2" color="gray">{t("walkIn.noResults")}</Text>
                )}
                <ul className="walk-in-results" aria-label={t("walkIn.results")}>
                  {searchTerm && results.map((profile) => (
                    <ProfileRow
                      key={profile._id}
                      profile={profile}
                      actionLabel={t("walkIn.select")}
                      onAction={selectProfile}
                    />
                  ))}
                  <li className="walk-in-results__new">
                    <Button type="button" variant="ghost" onClick={startNewPatient}>
                      <PlusIcon aria-hidden="true" />
                      {typed ? t("walkIn.newPatientNamed", { text: typed }) : t("walkIn.newPatient")}
                    </Button>
                  </li>
                </ul>
              </>
            )}

            {isNewPatient && (
              <div className="walk-in-new">
                <div className="walk-in-new__names">
                  <Field label={t("walkIn.firstName")}>
                    <TextField.Root
                      required
                      autoFocus
                      value={patient.firstName}
                      onChange={(event) => updatePatient("firstName", event.target.value)}
                    />
                  </Field>
                  <Field label={t("walkIn.lastName")}>
                    <TextField.Root
                      value={patient.lastName}
                      onChange={(event) => updatePatient("lastName", event.target.value)}
                    />
                  </Field>
                </div>
                <Field label={t("walkIn.phone")}>
                  <TextField.Root
                    type="tel"
                    dir="ltr"
                    value={patient.phone}
                    onChange={(event) => updatePatient("phone", event.target.value)}
                  />
                </Field>
                <Field label={t("walkIn.email")} hint={t("walkIn.optional")}>
                  <TextField.Root
                    type="email"
                    dir="ltr"
                    value={patient.email}
                    onChange={(event) => updatePatient("email", event.target.value)}
                  />
                </Field>
                <Flex justify="start">
                  <Button type="button" variant="ghost" onClick={resetPatient}>
                    {t("walkIn.backToSearch")}
                  </Button>
                </Flex>
              </div>
            )}
          </section>

          {hasPatient && (
            <section className="walk-in-step">
              {config?.specialtyMode !== "single" && (
                <Field label={t("walkIn.specialty")}>
                  <select
                    className="walk-in-select"
                    value={selectedSpecialty || ""}
                    onChange={(event) => updateBooking("specialtyId", event.target.value)}
                    required
                  >
                    {allowedSpecialties.map((specialty) => (
                      <option key={specialty._id} value={specialty._id}>
                        {specialty.localizedName || specialty.name?.[i18n.language] || specialty.name?.en}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label={t("walkIn.doctor")}>
                <select
                  className="walk-in-select"
                  value={booking.doctorId}
                  onChange={(event) => updateBooking("doctorId", event.target.value)}
                  required
                >
                  <option value="">{t("walkIn.chooseDoctor")}</option>
                  {doctors.map((doctor) => (
                    <option key={doctor.id} value={doctor.id}>{doctor.fullName}</option>
                  ))}
                </select>
              </Field>
              <SlotPicker
                key={booking.doctorId}
                doctorId={booking.doctorId}
                value={booking.date}
                onChange={(slot) => updateBooking("date", slot)}
              />
            </section>
          )}

          {awaitingConfirmation && (
            <div role="alert" className="walk-in-duplicates">
              {duplicates.emailHasAccount && (
                <Text as="p" color="orange">{t("walkIn.emailHasAccount")}</Text>
              )}
              {duplicates.profiles.length > 0 && (
                <Text as="p" color="orange">{t("walkIn.duplicateWarning")}</Text>
              )}
              <ul className="walk-in-results">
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

          {error && <FormError>{getApiErrorMessage(error, t("common.error"), t)}</FormError>}

          {hasPatient && (
            <div className="walk-in-sheet__foot">
              <Button
                type="submit"
                size="3"
                color={awaitingConfirmation ? "orange" : undefined}
                disabled={createMutation.isPending || checkMutation.isPending || !booking.date}
              >
                {submitLabel}
              </Button>
            </div>
          )}
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}

export default WalkInPanel;
