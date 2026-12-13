import { useState } from "react";
import { useTranslation } from "react-i18next";
import LoadingButton from "../common/LoadingButton";
import { getSpecialtyDisplayName, shouldShowSpecialtySelector } from "../../utils/specialtyUi";

const emptyDoctor = {
  fullName: "",
  specialtyId: "",
  email: "",
  phone: "",
  bio: "",
};

function DoctorForm({ doctor, specialties = [], specialtyMode = "multi", defaultSpecialtyId, isSaving, errorMessage, onSubmit, onCancel }) {
  const { t, i18n } = useTranslation();
  const [form, setForm] = useState(() => ({
    fullName: doctor?.fullName || emptyDoctor.fullName,
    specialtyId:
      doctor?.specialtyId?._id ||
      doctor?.specialtyId ||
      defaultSpecialtyId ||
      specialties[0]?._id ||
      emptyDoctor.specialtyId,
    email: doctor?.email || emptyDoctor.email,
    phone: doctor?.phone || emptyDoctor.phone,
    bio: doctor?.bio || emptyDoctor.bio,
  }));

  // Single mode: no choice to make, but the admin still sees which specialty applies.
  const fixedSpecialty = shouldShowSpecialtySelector(specialtyMode, specialties.length)
    ? null
    : specialties.find((specialty) => specialty._id === form.specialtyId) || specialties[0] || null;

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    onSubmit(form);
  };

  return (
    <form className="doctor-form" onSubmit={handleSubmit}>
      <div className="doctor-form__heading">
        <div>
          <p className="admin-dashboard__eyebrow">
            {doctor ? t("doctor.update") : t("doctor.create")}
          </p>
          <h2>{doctor ? t("doctor.update") : t("doctor.create")}</h2>
        </div>
      </div>

      {errorMessage && (
        <p className="admin-state admin-state--error" role="alert">
          {errorMessage}
        </p>
      )}

      <div className="responsive-form">
        <label>
          {t("doctor.fullName")}
          <input
            name="fullName"
            value={form.fullName}
            onChange={handleChange}
            required
            autoComplete="name"
          />
        </label>
        {shouldShowSpecialtySelector(specialtyMode, specialties.length) ? <label>
          {t("doctor.specialty")}
          <select
            name="specialtyId"
            value={form.specialtyId}
            onChange={handleChange}
            required
          >
            {specialties.map((specialty) => (
              <option key={specialty._id} value={specialty._id}>
                {specialty.localizedName || specialty.name?.[i18n.language] || specialty.name?.en}
              </option>
            ))}
          </select>
        </label> : fixedSpecialty ? (
          <div className="form-field">
            <span className="doctor-form__label" id="doctor-fixed-specialty-label">
              {t("doctor.specialty")}
            </span>
            <output
              className="doctor-form__readonly"
              aria-labelledby="doctor-fixed-specialty-label"
            >
              {getSpecialtyDisplayName(fixedSpecialty, i18n.language)}
            </output>
          </div>
        ) : null}
        <label>
          {t("doctor.email")}
          <input
            name="email"
            type="email"
            value={form.email}
            onChange={handleChange}
            autoComplete="email"
          />
        </label>
        <label>
          {t("doctor.phone")}
          <input
            name="phone"
            value={form.phone}
            onChange={handleChange}
            autoComplete="tel"
          />
        </label>
        <label className="doctor-form__bio">
          {t("doctor.bio")}
          <textarea
            name="bio"
            value={form.bio}
            onChange={handleChange}
            rows="4"
          />
        </label>
      </div>

      <div className="responsive-actions">
        <LoadingButton
          type="submit"
          className="admin-button"
          loading={isSaving}
        >
          {t("common.save")}
        </LoadingButton>
        {doctor && (
          <button type="button" className="admin-button admin-button--muted" onClick={onCancel}>
            {t("common.cancel")}
          </button>
        )}
      </div>
    </form>
  );
}

export default DoctorForm;
