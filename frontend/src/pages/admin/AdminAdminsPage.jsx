import { useState } from "react";
import {
  Badge,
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
import useAuth from "../../hooks/useAuth";
import { useSpecialties } from "../../hooks/useSpecialties";
import {
  useAdmins,
  useCreateAdmin,
  useDemoteAdmin,
  useSetAdminActive,
  useSetAdminPassword,
  useUpdateAdmin,
} from "../../hooks/useUsers";
import { getApiErrorMessage } from "../../utils/apiError";
import ResetPasswordDialog from "../../components/admin/ResetPasswordDialog";
import FormError from "../../components/common/FormError";

const emptyForm = { name: "", username: "", email: "", password: "" };

const DemoteDialog = ({ target, mode, specialties, mutation, onClose }) => {
  const { t } = useTranslation();
  const [specialtyIds, setSpecialtyIds] = useState([]);

  const close = () => {
    if (mutation.isPending) return;
    setSpecialtyIds([]);
    mutation.reset();
    onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    try {
      await mutation.mutateAsync({
        id: target._id,
        specialtyIds: mode === "multi" ? specialtyIds : [],
      });
      setSpecialtyIds([]);
      onClose();
    } catch {
      // The error is shown inside the dialog.
    }
  };

  return (
    <Dialog.Root open={Boolean(target)} onOpenChange={(open) => !open && close()}>
      <Dialog.Content maxWidth="460px">
        <Dialog.Title>{t("admins.demote")}</Dialog.Title>
        <Dialog.Description size="2" mb="4">
          {t("admins.demoteConfirm", { name: target?.name })}
        </Dialog.Description>
        <form className="form-stack" onSubmit={submit}>
          {mode === "multi" && (
            <fieldset className="form-reset form-field">
              <legend className="form-legend">{t("staff.specialties")}</legend>
              <Text as="p" size="2" color="gray">
                {t("staff.specialtiesHint")}
              </Text>
              <CheckboxGroup.Root
                className="checkbox-grid"
                value={specialtyIds}
                onValueChange={setSpecialtyIds}
              >
                {specialties.map((specialty) => (
                  <CheckboxGroup.Item key={specialty._id} value={specialty._id}>
                    {specialty.localizedName || specialty.name?.en}
                  </CheckboxGroup.Item>
                ))}
              </CheckboxGroup.Root>
            </fieldset>
          )}
          {mutation.error && (
            <FormError>
              {getApiErrorMessage(mutation.error, t("common.error"), t)}
            </FormError>
          )}
          <Flex gap="3" justify="end" wrap="wrap">
            <Button type="button" variant="soft" color="gray" onClick={close}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" color="red" loading={mutation.isPending}>
              {t("admins.demote")}
            </Button>
          </Flex>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
};

const AdminAdminsPage = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [passwordTarget, setPasswordTarget] = useState(null);
  const [demoteTarget, setDemoteTarget] = useState(null);
  const adminsQuery = useAdmins();
  const specialtiesQuery = useSpecialties();
  const createMutation = useCreateAdmin();
  const updateMutation = useUpdateAdmin();
  const activeMutation = useSetAdminActive();
  const demoteMutation = useDemoteAdmin();
  const passwordMutation = useSetAdminPassword();
  const admins = adminsQuery.data?.data?.admins || [];
  const specialties = specialtiesQuery.data?.data?.specialties || [];
  const mode = specialtiesQuery.data?.data?.config?.specialtyMode;
  const error =
    adminsQuery.error || createMutation.error || updateMutation.error || activeMutation.error;

  const reset = () => {
    setForm(emptyForm);
    setEditingId("");
    createMutation.reset();
    updateMutation.reset();
  };

  const submit = async (event) => {
    event.preventDefault();
    try {
      if (editingId) {
        await updateMutation.mutateAsync({ id: editingId, payload: { name: form.name } });
      } else {
        const email = form.email.trim();
        await createMutation.mutateAsync({
          name: form.name,
          username: form.username.trim().toLowerCase(),
          ...(email ? { email } : {}),
          password: form.password,
        });
      }
      reset();
    } catch {
      // The error is shown below the form.
    }
  };

  const edit = (admin) => {
    setEditingId(admin._id);
    setForm({
      name: admin.name || "",
      username: admin.username || "",
      email: admin.email || "",
      password: "",
    });
  };

  return (
    <section className="admin-admins page-container">
      <Heading size="7">{t("admin.admins")}</Heading>
      <Text color="gray">{t("admins.description")}</Text>
      <Card mt="5">
        <form onSubmit={submit}>
          <fieldset
            className="form-reset responsive-form"
            disabled={createMutation.isPending || updateMutation.isPending}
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
              <Text as="label" htmlFor="admin-username" size="2" weight="medium">
                {t("staff.username")}
              </Text>
              <TextField.Root
                id="admin-username"
                dir="ltr"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                minLength={3}
                maxLength={32}
                pattern="[A-Za-z0-9._\-]{3,32}"
                aria-describedby="admin-username-hint"
                value={form.username}
                disabled={Boolean(editingId)}
                onChange={(event) => setForm({ ...form, username: event.target.value })}
                required
              />
              <Text as="p" id="admin-username-hint" size="1" color="gray">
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
            <Flex gap="3" wrap="wrap" justify="end" className="form-field--full">
              {editingId && (
                <Button type="button" variant="soft" color="gray" onClick={reset}>
                  {t("common.cancel")}
                </Button>
              )}
              <Button type="submit">
                {editingId ? t("common.save") : t("admins.create")}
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
        {admins.map((admin) => {
          const isSelf = String(admin._id) === String(user?.id);
          return (
            <Card key={admin._id}>
              <Flex justify="between" align="center" gap="3" wrap="wrap">
                <div>
                  <Flex gap="2" align="center" wrap="wrap">
                    <Text weight="bold">{admin.name}</Text>
                    {isSelf && <Badge color="blue">{t("admins.you")}</Badge>}
                  </Flex>
                  {admin.username && (
                    <Text as="p" size="2">
                      <bdi dir="ltr">{admin.username}</bdi>
                    </Text>
                  )}
                  {admin.email && (
                    <Text as="p" size="2" color="gray">
                      <bdi dir="ltr">{admin.email}</bdi>
                    </Text>
                  )}
                  <Text as="p" size="2">
                    {admin.isActive ? t("staff.active") : t("staff.inactive")}
                  </Text>
                </div>
                <Flex gap="2" wrap="wrap">
                  <Button type="button" variant="soft" onClick={() => edit(admin)}>
                    {t("common.edit")}
                  </Button>
                  {!isSelf && (
                    <>
                      <Button
                        type="button"
                        color={admin.isActive ? "red" : "green"}
                        onClick={() =>
                          activeMutation.mutate({ id: admin._id, isActive: !admin.isActive })
                        }
                      >
                        {admin.isActive ? t("staff.deactivate") : t("staff.activate")}
                      </Button>
                      <Button
                        type="button"
                        variant="soft"
                        onClick={() => setPasswordTarget(admin)}
                      >
                        {t("staff.resetPassword")}
                      </Button>
                      <Button
                        type="button"
                        variant="soft"
                        color="red"
                        onClick={() => setDemoteTarget(admin)}
                      >
                        {t("admins.demote")}
                      </Button>
                    </>
                  )}
                </Flex>
              </Flex>
            </Card>
          );
        })}
      </Flex>
      <ResetPasswordDialog
        target={passwordTarget}
        mutation={passwordMutation}
        onClose={() => setPasswordTarget(null)}
      />
      <DemoteDialog
        target={demoteTarget}
        mode={mode}
        specialties={specialties}
        mutation={demoteMutation}
        onClose={() => setDemoteTarget(null)}
      />
    </section>
  );
};

export default AdminAdminsPage;
