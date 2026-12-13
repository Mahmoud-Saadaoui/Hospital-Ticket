import { useState } from "react";
import {
  Avatar,
  Card,
  Container,
  Flex,
  Separator,
  Text,
  TextField,
} from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { EnvelopeClosedIcon, PersonIcon } from "@radix-ui/react-icons";
import useAuth from "../hooks/useAuth";
import { useMe, useUpdateMe } from "../hooks/useUsers";
import { getApiErrorMessage } from "../utils/apiError";
import LoadingButton from "../components/common/LoadingButton";
import { useChangePassword } from "../hooks/usePassword";
import PrivacyDataSection from "../components/profile/PrivacyDataSection";
import FormError from "../components/common/FormError";

const ProfileDetailsForm = ({ profile, onSaved }) => {
  const { t } = useTranslation();
  const updateMeMutation = useUpdateMe();
  const [name, setName] = useState(profile.name || "");
  const [phone, setPhone] = useState(profile.phone || "");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSaved(false);
    try {
      const response = await updateMeMutation.mutateAsync({ name, phone });
      const nextUser = response?.data?.user;
      if (nextUser) {
        setName(nextUser.name);
        setPhone(nextUser.phone);
        onSaved(nextUser);
      }
      setSaved(true);
    } catch (submitError) {
      setError(getApiErrorMessage(submitError, t("errors.generic"), t));
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <Flex direction="column" gap="4">
        {error && (
          <FormError>
            {error}
          </FormError>
        )}
        {saved && (
          <Text color="green" role="status">
            {t("profile.saved")}
          </Text>
        )}

        <label>
          <Text size="2" weight="medium">{t("profile.name")}</Text>
          <TextField.Root
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            required
          >
            <TextField.Slot><PersonIcon /></TextField.Slot>
          </TextField.Root>
        </label>

        <Flex direction="column" gap="1">
          <Text size="2" weight="medium">{t("profile.email")}</Text>
          <Flex align="center" gap="2">
            <EnvelopeClosedIcon aria-hidden="true" />
            <Text dir="ltr">{profile.email}</Text>
          </Flex>
        </Flex>

        <label>
          <Text size="2" weight="medium">{t("profile.phone")}</Text>
          <TextField.Root
            type="tel"
            dir="ltr"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            autoComplete="tel"
            required
          />
        </label>

        <Flex justify="end">
          <LoadingButton type="submit" loading={updateMeMutation.isPending}>
            {t("common.save")}
          </LoadingButton>
        </Flex>
      </Flex>
    </form>
  );
};

const Profile = () => {
  const { t } = useTranslation();
  const { user, updateUser: updateAuthUser } = useAuth();
  const meQuery = useMe();
  const changePasswordMutation = useChangePassword();
  const [localError, setLocalError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const profile = meQuery.data?.data?.user;
  const roles = user?.roles || [];
  // D2: an admin manages staff passwords; staff cannot change their own.
  const canChangePassword = !(roles.includes("staff") && !roles.includes("admin"));
  // T43: only patients export or delete their own data; staff accounts are admin-managed.
  const isPatientOnly = roles.length > 0 && roles.every((role) => role === "patient");
  const displayName = profile?.name || user?.name || "";
  const initials =
    displayName
      .split(" ")
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "U";

  if (!user) {
    return (
      <Container size="2" py="9">
        <Text role="status">{t("common.empty")}</Text>
      </Container>
    );
  }

  const handlePasswordChange = async (event) => {
    event.preventDefault();
    setLocalError("");
    try {
      await changePasswordMutation.mutateAsync({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
    } catch (error) {
      setLocalError(getApiErrorMessage(error, t("errors.generic"), t));
    }
  };

  return (
    <Container size="2" py={{ initial: "6", sm: "9" }}>
      <Flex direction="column" gap="5">
        <Text size={{ initial: "7", sm: "8" }} weight="bold" as="h1">
          {t("profile.title")}
        </Text>

        <Card
          style={{
            backgroundColor: "var(--color-surface)",
            border: "1px solid var(--color-border)",
          }}
        >
          <Flex direction="column" gap="5" p="4">
            <Flex align="center" gap="4">
              <Avatar size="6" fallback={initials} radius="full" />
              <Flex direction="column" gap="1">
                <Text size="5" weight="bold">
                  {displayName}
                </Text>
                <Text color="gray">
                  {t(`roles.${user?.roles?.[0] || "patient"}`)}
                </Text>
              </Flex>
            </Flex>

            <Separator size="4" />

            {meQuery.isPending && (
              <Text role="status">{t("common.loading")}</Text>
            )}
            {meQuery.isError && (
              <FormError>
                {getApiErrorMessage(meQuery.error, t("errors.generic"), t)}
              </FormError>
            )}
            {profile && (
              <ProfileDetailsForm
                key={profile.id}
                profile={profile}
                onSaved={(nextUser) => updateAuthUser({ name: nextUser.name })}
              />
            )}

            <Separator size="4" />

            {!canChangePassword && (
              <Flex direction="column" gap="2">
                <Text size="5" weight="bold">
                  {t("profile.changePassword")}
                </Text>
                <Text color="gray">{t("profile.passwordManagedByAdmin")}</Text>
              </Flex>
            )}

            {canChangePassword && localError && (
              <FormError>
                {localError}
              </FormError>
            )}

            {canChangePassword && (
              <form onSubmit={handlePasswordChange}>
                <Flex direction="column" gap="4">
                  <Text size="5" weight="bold">
                    {t("profile.changePassword")}
                  </Text>
                  <label>
                    <Text size="2" weight="medium">{t("profile.currentPassword")}</Text>
                    <TextField.Root
                      type="password"
                      value={currentPassword}
                      onChange={(event) => setCurrentPassword(event.target.value)}
                      autoComplete="current-password"
                      required
                    />
                  </label>
                  <label>
                    <Text size="2" weight="medium">{t("profile.newPassword")}</Text>
                    <TextField.Root
                      type="password"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      autoComplete="new-password"
                      required
                    />
                  </label>
                  <LoadingButton
                    type="submit"
                    loading={changePasswordMutation.isPending}
                  >
                    {t("profile.changePassword")}
                  </LoadingButton>
                </Flex>
              </form>
            )}

            {isPatientOnly && profile && (
              <>
                <Separator size="4" />
                <PrivacyDataSection hasPassword={profile.hasPassword !== false} />
              </>
            )}
          </Flex>
        </Card>
      </Flex>
    </Container>
  );
};

export default Profile;
