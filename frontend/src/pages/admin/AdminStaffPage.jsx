import { useState } from "react";
import {
  Button,
  Card,
  CheckboxGroup,
  Dialog,
  Flex,
  Heading,
  Text,
  TextField,
} from "@radix-ui/themes";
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

const emptyForm = { name: "", username: "", email: "", password: "", specialtyIds: [] };

const ResetPasswordDialog = ({ staffMember, mutation, onClose }) => {
  const { t } = useTranslation();
  const [newPassword, setNewPassword] = useState("");

  const close = () => {
    if (mutation.isPending) return;
    setNewPassword("");
    mutation.reset();
    onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    try {
      await mutation.mutateAsync({ staffId: staffMember._id, newPassword });
      setNewPassword("");
      onClose();
    } catch {
      // The error is shown inside the dialog.
    }
  };

  return (
    <Dialog.Root open={Boolean(staffMember)} onOpenChange={(open) => !open && close()}>
      <Dialog.Content maxWidth="420px">
        <Dialog.Title>{t("staff.resetPassword")}</Dialog.Title>
        <Dialog.Description size="2" mb="4">
          {staffMember?.name}
        </Dialog.Description>
        <form className="form-stack" onSubmit={submit}>
          <Text as="label" className="form-field" size="2" weight="medium">
            {t("staff.newPassword")}
            <TextField.Root
              type="password"
              autoComplete="new-password"
              dir="ltr"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
              autoFocus
            />
          </Text>
          {mutation.error && (
            <Text color="red" size="2" role="alert">
              {getApiErrorMessage(mutation.error, t("common.error"), t)}
            </Text>
          )}
          <Flex gap="3" justify="end" wrap="wrap">
            <Button type="button" variant="soft" color="gray" onClick={close}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              {t("common.save")}
            </Button>
          </Flex>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
};

const AdminStaffPage = () => {
  const { t, i18n } = useTranslation();
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [passwordTarget, setPasswordTarget] = useState(null);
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
  const error = createMutation.error || updateMutation.error || activeMutation.error;

  const reset = () => {
    setForm(emptyForm);
    setEditingId("");
    createMutation.reset();
    updateMutation.reset();
  };

  const submit = async (event) => {
    event.preventDefault();
    const specialtyIds = mode === "multi" ? form.specialtyIds : [];
    if (editingId) {
      await updateMutation.mutateAsync({
        staffId: editingId,
        payload: { name: form.name, specialtyIds },
      });
    } else {
      const email = form.email.trim();
      await createMutation.mutateAsync({
        name: form.name,
        username: form.username.trim().toLowerCase(),
        ...(email ? { email } : {}),
        password: form.password,
        specialtyIds,
      });
    }
    reset();
  };

  const edit = (staffMember) => {
    setEditingId(staffMember._id);
    setForm({
      name: staffMember.name || "",
      username: staffMember.username || "",
      email: staffMember.email || "",
      password: "",
      specialtyIds: (staffMember.specialtyIds || []).map((item) =>
        typeof item === "string" ? item : item._id
      ),
    });
  };

  return (
    <section className="admin-staff page-container">
      <Heading size="7">{t("admin.staff")}</Heading>
      <Text color="gray">{t("admin.staffDescription")}</Text>
      <Card mt="5">
        <form onSubmit={submit}>
          <fieldset
            className="form-reset responsive-form"
            disabled={!formReady || createMutation.isPending || updateMutation.isPending}
          >
            <Text as="label" className="form-field" size="2" weight="medium">
              {t("staff.name")}
              <TextField.Root
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                required
              />
            </Text>
            <div className="form-field">
              <Text as="label" htmlFor="staff-username" size="2" weight="medium">
                {t("staff.username")}
              </Text>
              <TextField.Root
                id="staff-username"
                dir="ltr"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                minLength={3}
                maxLength={32}
                pattern="[A-Za-z0-9._\-]{3,32}"
                aria-describedby="staff-username-hint"
                value={form.username}
                disabled={Boolean(editingId)}
                onChange={(event) => setForm({ ...form, username: event.target.value })}
                required
              />
              <Text as="p" id="staff-username-hint" size="1" color="gray">
                {t("staff.usernameHint")}
              </Text>
            </div>
            <Text as="label" className="form-field" size="2" weight="medium">
              {t("staff.emailOptional")}
              <TextField.Root
                type="email"
                dir="ltr"
                autoComplete="off"
                value={form.email}
                disabled={Boolean(editingId)}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
              />
            </Text>
            {!editingId && (
              <Text as="label" className="form-field" size="2" weight="medium">
                {t("staff.password")}
                <TextField.Root
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(event) => setForm({ ...form, password: event.target.value })}
                  required
                />
              </Text>
            )}
            {mode === "multi" && (
              <fieldset className="form-reset form-field form-field--full">
                <legend className="form-legend">{t("staff.specialties")}</legend>
                <Text as="p" size="2" color="gray">
                  {t("staff.specialtiesHint")}
                </Text>
                <CheckboxGroup.Root
                  className="checkbox-grid"
                  value={form.specialtyIds}
                  onValueChange={(specialtyIds) => setForm({ ...form, specialtyIds })}
                >
                  {specialties.map((specialty) => (
                    <CheckboxGroup.Item key={specialty._id} value={specialty._id}>
                      {specialty.localizedName || specialty.name?.en}
                    </CheckboxGroup.Item>
                  ))}
                </CheckboxGroup.Root>
              </fieldset>
            )}
            <Flex gap="3" wrap="wrap" className="form-field--full">
              <Button type="submit">
                {editingId ? t("common.save") : t("staff.create")}
              </Button>
              {editingId && (
                <Button type="button" variant="soft" color="gray" onClick={reset}>
                  {t("common.cancel")}
                </Button>
              )}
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
        {staff.map((staffMember) => (
          <Card key={staffMember._id}>
            <Flex justify="between" align="center" gap="3" wrap="wrap">
              <div>
                <Text weight="bold">{staffMember.name}</Text>
                {staffMember.username && (
                  <Text as="p" size="2">
                    <bdi dir="ltr">{staffMember.username}</bdi>
                  </Text>
                )}
                {staffMember.email && (
                  <Text as="p" size="2" color="gray">
                    <bdi dir="ltr">{staffMember.email}</bdi>
                  </Text>
                )}
                {mode === "multi" && (
                  <Text as="p" size="2" color="gray">
                    {(staffMember.specialtyIds || [])
                      .map((item) => item?.name?.[i18n.language] || item?.name?.en)
                      .filter(Boolean)
                      .join(i18n.language === "ar" ? "، " : ", ") || t("staff.noSpecialty")}
                  </Text>
                )}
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
                  onClick={() => setPasswordTarget(staffMember)}
                >
                  {t("staff.resetPassword")}
                </Button>
              </Flex>
            </Flex>
          </Card>
        ))}
      </Flex>
      <ResetPasswordDialog
        staffMember={passwordTarget}
        mutation={passwordMutation}
        onClose={() => setPasswordTarget(null)}
      />
    </section>
  );
};

export default AdminStaffPage;
