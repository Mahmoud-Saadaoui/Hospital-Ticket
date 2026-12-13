import { useState } from "react";
import { Badge, Button, Card, Flex, Heading, Text, TextField } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import {
  useCreateSpecialty,
  useDeleteSpecialty,
  useSpecialties,
  useUpdateSpecialty,
} from "../../hooks/useSpecialties";
import { getApiErrorMessage } from "../../utils/apiError";

const emptyForm = { key: "", fr: "", en: "", ar: "" };
const FIELDS = [
  { name: "key", dir: "ltr" },
  { name: "fr", dir: "ltr" },
  { name: "en", dir: "ltr" },
  { name: "ar", dir: "rtl" },
];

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
      <Heading size="7">{t("admin.specialties")}</Heading>
      <Text color="gray">{t("admin.specialtiesDescription")}</Text>
      <Card mt="5">
        <form onSubmit={submit}>
          <fieldset className="form-reset responsive-form" disabled={createMutation.isPending}>
            {FIELDS.map(({ name, dir }) => (
              <Text as="label" key={name} className="form-field" size="2" weight="medium">
                {t(`admin.specialty${name.toUpperCase()}`)}
                <TextField.Root
                  dir={dir}
                  value={form[name]}
                  onChange={(event) => setForm({ ...form, [name]: event.target.value })}
                  required
                />
              </Text>
            ))}
            <Flex justify="end" className="form-field--full">
              <Button type="submit" loading={createMutation.isPending}>
                {t("common.save")}
              </Button>
            </Flex>
          </fieldset>
        </form>
      </Card>
      {error && (
        <Text as="p" color="red" role="alert" mt="3">
          {getApiErrorMessage(error, t("common.error"), t)}
        </Text>
      )}
      <Flex direction="column" gap="3" mt="5">
        {specialties.map((specialty) => (
          <Card key={specialty._id}>
            <Flex justify="between" align="center" gap="3" wrap="wrap">
              <Flex align="center" gap="2" wrap="wrap">
                <Text weight="bold">{specialty.localizedName || specialty.name?.en}</Text>
                <Badge color={specialty.active ? "green" : "gray"}>
                  {specialty.active ? t("staff.active") : t("staff.inactive")}
                </Badge>
              </Flex>
              <Flex gap="2" wrap="wrap">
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
              </Flex>
            </Flex>
          </Card>
        ))}
      </Flex>
    </section>
  );
};

export default AdminSpecialtiesPage;
