import { useState } from "react";
import { Button } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import {
  useCreateSpecialty,
  useDeleteSpecialty,
  useSpecialties,
  useUpdateSpecialty,
} from "../../hooks/useSpecialties";
import { getApiErrorMessage } from "../../utils/apiError";

const emptyForm = { key: "", fr: "", en: "", ar: "" };

const AdminSpecialtiesPage = () => {
  const { t } = useTranslation();
  const [form, setForm] = useState(emptyForm);
  const specialtiesQuery = useSpecialties(undefined, false);
  const createMutation = useCreateSpecialty();
  const updateMutation = useUpdateSpecialty();
  const deleteMutation = useDeleteSpecialty();
  const specialties = specialtiesQuery.data?.data?.specialties || [];
  const error = createMutation.error || updateMutation.error || deleteMutation.error;

  const submit = async (event) => {
    event.preventDefault();
    await createMutation.mutateAsync({
      key: form.key,
      name: { fr: form.fr, en: form.en, ar: form.ar },
    });
    setForm(emptyForm);
  };

  return (
    <section className="admin-specialties page-container">
      <header className="admin-dashboard__header">
        <div>
          <p className="admin-dashboard__eyebrow">HOSPITAL / ADMIN</p>
          <h2>{t("admin.specialties")}</h2>
          <p>{t("admin.specialtiesDescription")}</p>
        </div>
      </header>
      <form className="responsive-form" onSubmit={submit}>
        {["key", "fr", "en", "ar"].map((field) => (
          <label key={field}>
            {t(`admin.specialty${field.toUpperCase()}`)}
            <input
              value={form[field]}
              onChange={(event) => setForm({ ...form, [field]: event.target.value })}
              required
            />
          </label>
        ))}
        <Button type="submit" disabled={createMutation.isPending}>
          {t("common.save")}
        </Button>
      </form>
      {error && (
        <p className="admin-state admin-state--error" role="alert">
          {getApiErrorMessage(error, t("common.error"), t)}
        </p>
      )}
      <div className="admin-list-section">
        {specialties.map((specialty) => (
          <div key={specialty._id} className="responsive-actions">
            <span>{specialty.localizedName || specialty.name.en}</span>
            <Button
              type="button"
              variant="soft"
              onClick={() =>
                updateMutation.mutate({
                  specialtyId: specialty._id,
                  payload: { active: !specialty.active },
                })
              }
            >
              {specialty.active ? t("admin.deactivate") : t("admin.activate")}
            </Button>
            <Button
              type="button"
              color="red"
              onClick={() => deleteMutation.mutate(specialty._id)}
            >
              {t("common.delete")}
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
};

export default AdminSpecialtiesPage;
