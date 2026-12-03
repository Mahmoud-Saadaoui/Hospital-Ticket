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
import { useUpdateUser, useUploadUserImage } from "../hooks/useUsers";
import getApiError from "../utils/apiError";
import LoadingButton from "../components/common/LoadingButton";
import { getRoleLabel } from "../utils/roles";
import { useChangePassword } from "../hooks/usePassword";

const MAX_IMAGE_SIZE = 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
];

const Profile = () => {
  const { t } = useTranslation();
  const { user, updateUser: updateAuthUser } = useAuth();
  const updateUserMutation = useUpdateUser();
  const uploadUserImage = useUploadUserImage();
  const changePasswordMutation = useChangePassword();
  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [password, setPassword] = useState("");
  const [profilePhoto, setProfilePhoto] = useState(
    user?.profilePhoto?.url || ""
  );
  const [localError, setLocalError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const initials =
    name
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

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLocalError("");

    try {
      await updateUserMutation.mutateAsync({
        userId: user.id,
        payload: { name, email, phone, password },
      });
      setPassword("");
    } catch (error) {
      setLocalError(getApiError(error, t("errors.generic")).message);
    }
  };

  const handlePhotoChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    if (
      file.size > MAX_IMAGE_SIZE ||
      !ACCEPTED_IMAGE_TYPES.includes(file.type)
    ) {
      setLocalError(
        `${t("upload.maxSize")} ${t("upload.invalidFormat")}`
      );
      return;
    }

    setLocalError("");

    try {
      const response = await uploadUserImage.mutateAsync(file);
      const nextProfilePhoto = response?.data?.profilePhoto;
      setProfilePhoto(nextProfilePhoto?.url || profilePhoto);
      if (nextProfilePhoto) {
        updateAuthUser({ profilePhoto: nextProfilePhoto });
      }
    } catch (error) {
      setLocalError(getApiError(error, t("errors.generic")).message);
    }
  };

  const handlePasswordChange = async (event) => {
    event.preventDefault();
    setLocalError("");
    try {
      await changePasswordMutation.mutateAsync({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
    } catch (error) {
      setLocalError(getApiError(error, t("errors.generic"), t).message);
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
              <Avatar size="6" src={profilePhoto} fallback={initials} radius="full" />
              <Flex direction="column" gap="1">
                <Text size="5" weight="bold">
                  {name}
                </Text>
                <Text color="gray">
                  {getRoleLabel(user?.roles?.[0] || (user?.isAdmin ? "admin" : "patient"), t)}
                </Text>
              </Flex>
            </Flex>

            <Separator size="4" />

            {localError && (
              <Text color="red" role="alert">
                {localError}
              </Text>
            )}

            <label>
              <Text size="2" weight="medium">
                {t("upload.chooseImage")}
              </Text>
              <input
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                onChange={handlePhotoChange}
                disabled={uploadUserImage.isPending}
                style={{ display: "block", marginBlockStart: "0.5rem" }}
              />
            </label>

            <form onSubmit={handleSubmit}>
              <Flex direction="column" gap="4">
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

                <label>
                  <Text size="2" weight="medium">{t("profile.email")}</Text>
                  <TextField.Root
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="email"
                    required
                  >
                    <TextField.Slot><EnvelopeClosedIcon /></TextField.Slot>
                  </TextField.Root>
                </label>

                <label>
                  <Text size="2" weight="medium">{t("profile.phone")}</Text>
                  <TextField.Root
                    type="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    autoComplete="tel"
                    required
                  />
                </label>

                <label>
                  <Text size="2" weight="medium">{t("profile.password")}</Text>
                  <TextField.Root
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="current-password"
                    required
                  />
                </label>

                <LoadingButton
                  type="submit"
                  loading={updateUserMutation.isPending}
                >
                  {t("common.save")}
                </LoadingButton>
              </Flex>
            </form>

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
          </Flex>
        </Card>
      </Flex>
    </Container>
  );
};

export default Profile;
