import { useState } from "react";
import { Button, Card, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useSpecialties } from "../hooks/useSpecialties";
import { useDoctorsBySpecialty } from "../hooks/useDoctors";
import { useCreateWalkIn } from "../hooks/useWalkIn";
import useAuth from "../hooks/useAuth";
import { getApiErrorMessage } from "../utils/apiError";

const WalkInPage = () => {
  const { t } = useTranslation();
  const { user, isAdmin } = useAuth();
  const specialtiesQuery = useSpecialties();
  const specialties = specialtiesQuery.data?.data?.specialties || [];
  const config = specialtiesQuery.data?.data?.config;
  const allowedSpecialties = isAdmin || config?.specialtyMode === "single"
    ? specialties
    : specialties.filter((specialty) =>
        user?.specialtyIds?.includes(specialty._id)
      );
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    specialtyId: "",
    doctorId: "",
    date: "",
  });
  const selectedSpecialty =
    form.specialtyId || config?.defaultSpecialtyId || allowedSpecialties[0]?._id;
  const doctorsQuery = useDoctorsBySpecialty(selectedSpecialty);
  const createMutation = useCreateWalkIn();
  const error = createMutation.error;

  const update = (name, value) =>
    setForm((current) => ({ ...current, [name]: value }));

  const submit = async (event) => {
    event.preventDefault();
    await createMutation.mutateAsync({
      ...form,
      specialtyId: undefined,
      doctorId: form.doctorId,
    });
  };

  return (
    <section className="page-container">
      <h1>{t("walkIn.title")}</h1>
      <p>{t("walkIn.description")}</p>
      <Card>
        <form className="responsive-form" onSubmit={submit}>
          <label>{t("walkIn.firstName")}<input required value={form.firstName} onChange={(e) => update("firstName", e.target.value)} /></label>
          <label>{t("walkIn.lastName")}<input value={form.lastName} onChange={(e) => update("lastName", e.target.value)} /></label>
          <label>{t("walkIn.phone")}<input value={form.phone} onChange={(e) => update("phone", e.target.value)} /></label>
          <label>{t("walkIn.email")}<input type="email" value={form.email} onChange={(e) => update("email", e.target.value)} /></label>
          {config?.specialtyMode !== "single" && (
            <label>{t("walkIn.specialty")}
              <select value={selectedSpecialty || ""} onChange={(e) => update("specialtyId", e.target.value)} required>
                {allowedSpecialties.map((specialty) => <option key={specialty._id} value={specialty._id}>{specialty.localizedName || specialty.name?.en}</option>)}
              </select>
            </label>
          )}
          <label>{t("walkIn.doctor")}
            <select value={form.doctorId} onChange={(e) => update("doctorId", e.target.value)} required>
              <option value="">{t("walkIn.chooseDoctor")}</option>
              {(doctorsQuery.data?.data?.doctors || []).map((doctor) => (
                <option key={doctor._id} value={doctor._id}>{doctor.fullName}</option>
              ))}
            </select>
          </label>
          <label>{t("walkIn.date")}<input type="datetime-local" value={form.date} onChange={(e) => update("date", e.target.value)} required /></label>
          <Button type="submit" disabled={createMutation.isPending}>{t("walkIn.book")}</Button>
        </form>
      </Card>
      {error && <Text color="red" role="alert">{getApiErrorMessage(error, t("common.error"), t)}</Text>}
      {createMutation.data?.data?.possibleDuplicates?.length > 0 && (
        <Text color="orange">{t("walkIn.duplicateWarning")}</Text>
      )}
      {createMutation.data && <Text color="green">{t("walkIn.success")}</Text>}
    </section>
  );
};

export default WalkInPage;
