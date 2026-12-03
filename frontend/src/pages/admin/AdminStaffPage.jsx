import { useState } from "react";
import { Button, Card, Flex, Heading, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { useSpecialties } from "../../hooks/useSpecialties";
import {
  useCreateStaff,
  useSetStaffActive,
  useSetStaffPassword,
  useStaff,
  useUpdateStaff,
} from "../../hooks/useUsers";
import { getApiErrorMessage } from "../../utils/apiError";

const emptyForm = { name: "", email: "", password: "", specialtyIds: [] };

const AdminStaffPage = () => {
  const { t } = useTranslation();
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const staffQuery = useStaff();
  const specialtiesQuery = useSpecialties();
  const createMutation = useCreateStaff();
  const updateMutation = useUpdateStaff();
  const activeMutation = useSetStaffActive();
  const passwordMutation = useSetStaffPassword();
  const staff = staffQuery.data?.data?.staff || [];
  const specialties = specialtiesQuery.data?.data?.specialties || [];
  const mode = specialtiesQuery.data?.data?.config?.specialtyMode;
  const formReady = specialtiesQuery.isSuccess;
  const error =
    createMutation.error ||
    updateMutation.error ||
    activeMutation.error ||
    passwordMutation.error;

  const reset = () => {
    setForm(emptyForm);
    setEditingId("");
    createMutation.reset();
    updateMutation.reset();
  };

  const submit = async (event) => {
    event.preventDefault();
    const payload = {
      ...form,
      specialtyIds: mode === "single" ? [] : form.specialtyIds,
    };
    if (editingId) {
      await updateMutation.mutateAsync({ staffId: editingId, payload });
    } else {
      await createMutation.mutateAsync(payload);
    }
    reset();
  };

  const edit = (staffMember) => {
    setEditingId(staffMember._id);
    setForm({
      name: staffMember.name || "",
      email: staffMember.email || "",
      password: "",
      specialtyIds: (staffMember.specialtyIds || []).map((item) =>
        typeof item === "string" ? item : item._id
      ),
    });
  };

  const resetPassword = (staffMember) => {
    const newPassword = window.prompt(t("staff.newPassword"));
    if (!newPassword) return;
    passwordMutation.mutate({
      staffId: staffMember._id,
      newPassword,
    });
  };

  return (
    <section className="admin-staff page-container">
      <Heading size="7">{t("admin.staff")}</Heading>
      <Text color="gray">{t("admin.staffDescription")}</Text>
      <Card mt="5">
        <form className="responsive-form" onSubmit={submit}>
          <fieldset disabled={!formReady || createMutation.isPending || updateMutation.isPending}>
          <label>
            {t("staff.name")}
            <input
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
          </label>
          <label>
            {t("staff.email")}
            <input
              type="email"
              value={form.email}
              disabled={Boolean(editingId)}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              required
            />
          </label>
          {!editingId && (
            <label>
              {t("staff.password")}
              <input
                type="password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                required
              />
            </label>
          )}
          {mode !== "single" && (
            <label>
              {t("staff.specialties")}
              <select
                multiple
                value={form.specialtyIds}
                onChange={(event) =>
                  setForm({
                    ...form,
                    specialtyIds: [...event.target.selectedOptions].map(
                      (option) => option.value
                    ),
                  })
                }
                required
              >
                {specialties.map((specialty) => (
                  <option key={specialty._id} value={specialty._id}>
                    {specialty.localizedName || specialty.name?.en}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Flex gap="3">
            <Button type="submit">
              {editingId ? t("common.save") : t("staff.create")}
            </Button>
            {editingId && (
              <Button type="button" variant="soft" onClick={reset}>
                {t("common.cancel")}
              </Button>
            )}
          </Flex>
          </fieldset>
        </form>
      </Card>
      {error && (
        <Text color="red" role="alert">
          {getApiErrorMessage(error, t("common.error"), t)}
        </Text>
      )}
      <Flex direction="column" gap="3" mt="5">
        {staff.map((staffMember) => (
          <Card key={staffMember._id}>
            <Flex justify="between" align="center" gap="3">
              <div>
                <Text weight="bold">{staffMember.name}</Text>
                <Text as="p" size="2">{staffMember.email}</Text>
                <Text as="p" size="2">
                  {staffMember.isActive ? t("staff.active") : t("staff.inactive")}
                </Text>
              </div>
              <Flex gap="2" wrap="wrap">
                <Button type="button" variant="soft" onClick={() => edit(staffMember)}>
                  {t("common.edit")}
                </Button>
                <Button
                  type="button"
                  color={staffMember.isActive ? "red" : "green"}
                  onClick={() =>
                    activeMutation.mutate({
                      staffId: staffMember._id,
                      isActive: !staffMember.isActive,
                    })
                  }
                >
                  {staffMember.isActive ? t("staff.deactivate") : t("staff.activate")}
                </Button>
                <Button
                  type="button"
                  variant="soft"
                  onClick={() => resetPassword(staffMember)}
                >
                  {t("staff.resetPassword")}
                </Button>
              </Flex>
            </Flex>
          </Card>
        ))}
      </Flex>
    </section>
  );
};

export default AdminStaffPage;
