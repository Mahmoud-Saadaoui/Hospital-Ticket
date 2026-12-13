import { useEffect, useState } from "react";
import {
  Button,
  Card,
  Checkbox,
  Flex,
  Heading,
  Select,
  Text,
  TextArea,
  TextField,
} from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import {
  useClinicSettings,
  useUpdateClinicSettings,
  useUploadClinicLogo,
} from "../../hooks/useClinic";
import getApiError, { getApiErrorMessage } from "../../utils/apiError";
import LoadingState from "../../components/common/LoadingState";
import ErrorState from "../../components/common/ErrorState";

// Same limits as the backend (photoUpload + validateImageFile): SVG is refused.
const LOGO_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const LOGO_MAX_BYTES = 1024 * 1024;
const LANGUAGES = [
  { code: "fr", label: "Français" },
  { code: "en", label: "English" },
  { code: "ar", label: "العربية" },
];

const toForm = (settings = {}) => ({
  nameFr: settings.name?.fr || "",
  nameEn: settings.name?.en || "",
  nameAr: settings.name?.ar || "",
  phone: settings.contact?.phone || "",
  email: settings.contact?.email || "",
  address: settings.contact?.address || "",
  defaultLanguage: settings.defaultLanguage || "fr",
  emailSenderName: settings.emailSenderName || "",
  cancellationCutoffHours: String(settings.cancellationCutoffHours ?? 24),
  noShowGraceMinutes: String(settings.noShowGraceMinutes ?? 60),
  retentionYears: String(settings.retentionYears ?? 5),
  remindersEnabled: Boolean(settings.remindersEnabled),
});

const toPatch = (form) => ({
  name: { fr: form.nameFr, en: form.nameEn, ar: form.nameAr },
  contact: { phone: form.phone, email: form.email, address: form.address },
  defaultLanguage: form.defaultLanguage,
  emailSenderName: form.emailSenderName,
  cancellationCutoffHours: Number(form.cancellationCutoffHours),
  noShowGraceMinutes: Number(form.noShowGraceMinutes),
  retentionYears: Number(form.retentionYears),
  remindersEnabled: form.remindersEnabled,
});

// Backend field path → form field.
const FIELD_PATHS = {
  "name.fr": "nameFr",
  "name.en": "nameEn",
  "name.ar": "nameAr",
  name: "nameFr",
  "contact.phone": "phone",
  "contact.email": "email",
  "contact.address": "address",
  contact: "phone",
};

const TEXT_FIELDS = [
  { name: "nameFr", label: "clinicSettings.nameFr", dir: "ltr" },
  { name: "nameEn", label: "clinicSettings.nameEn", dir: "ltr" },
  { name: "nameAr", label: "clinicSettings.nameAr", dir: "rtl" },
  { name: "phone", label: "clinicSettings.phone", dir: "ltr", type: "tel" },
  { name: "email", label: "clinicSettings.email", dir: "ltr", type: "email" },
  { name: "emailSenderName", label: "clinicSettings.emailSenderName", hint: "clinicSettings.emailSenderNameHint" },
  { name: "cancellationCutoffHours", label: "clinicSettings.cancellationCutoffHours", type: "number", min: 0, max: 720 },
  { name: "noShowGraceMinutes", label: "clinicSettings.noShowGraceMinutes", type: "number", min: 0, max: 1440 },
  {
    name: "retentionYears",
    label: "clinicSettings.retentionYears",
    hint: "clinicSettings.retentionYearsHint",
    type: "number",
    min: 1,
    max: 50,
  },
];

const LogoSection = ({ currentUrl }) => {
  const { t } = useTranslation();
  const uploadMutation = useUploadClinicLogo();
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [localError, setLocalError] = useState("");

  // The preview URL is revoked when replaced and on unmount.
  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl]);

  const selectFile = (selected) => {
    setFile(selected);
    setPreviewUrl(selected ? URL.createObjectURL(selected) : "");
  };

  const onFileChange = (event) => {
    const selected = event.target.files?.[0] || null;
    uploadMutation.reset();
    setLocalError("");
    if (selected && !LOGO_TYPES.includes(selected.type)) {
      selectFile(null);
      setLocalError(t("errors.invalidFileFormat"));
      return;
    }
    if (selected && selected.size > LOGO_MAX_BYTES) {
      selectFile(null);
      setLocalError(t("clinicSettings.logoTooLarge"));
      return;
    }
    selectFile(selected);
  };

  const upload = async () => {
    if (!file) return;
    try {
      await uploadMutation.mutateAsync(file);
      selectFile(null);
    } catch {
      // Shown from uploadMutation.error.
    }
  };

  const shownUrl = previewUrl || currentUrl;
  const error = localError || (uploadMutation.error && getApiErrorMessage(uploadMutation.error, t("common.error"), t));

  return (
    <Card mt="5">
      <Heading size="4" as="h2" mb="3">
        {t("clinicSettings.logo")}
      </Heading>
      <Flex gap="4" align="center" wrap="wrap">
        {shownUrl ? (
          <img
            src={shownUrl}
            alt={t("clinicSettings.logoPreview")}
            style={{ maxHeight: 96, maxWidth: 240, objectFit: "contain" }}
          />
        ) : (
          <Text color="gray">{t("clinicSettings.noLogo")}</Text>
        )}
        <Flex direction="column" gap="2">
          <Text as="label" size="2" weight="medium">
            {t("clinicSettings.chooseLogo")}
            <input
              type="file"
              accept={LOGO_TYPES.join(",")}
              onChange={onFileChange}
              style={{ display: "block", marginBlockStart: 4 }}
            />
          </Text>
          <Text size="1" color="gray">
            {t("clinicSettings.logoHint")}
          </Text>
          <Flex>
            <Button type="button" onClick={upload} disabled={!file} loading={uploadMutation.isPending}>
              {t("clinicSettings.uploadLogo")}
            </Button>
          </Flex>
        </Flex>
      </Flex>
      {uploadMutation.isSuccess && (
        <Text as="p" color="green" role="status" mt="3">
          {t("clinicSettings.logoSaved")}
        </Text>
      )}
      {error && (
        <Text as="p" color="red" role="alert" mt="3">
          {error}
        </Text>
      )}
    </Card>
  );
};

const SettingsForm = ({ settings }) => {
  const { t } = useTranslation();
  const updateMutation = useUpdateClinicSettings();
  const [form, setForm] = useState(() => toForm(settings));

  const apiError = updateMutation.error ? getApiError(updateMutation.error) : null;
  const fieldErrors = {};
  for (const { field } of apiError?.fieldErrors || []) {
    const key = FIELD_PATHS[field] || field;
    fieldErrors[key] = true;
  }

  const set = (name, value) => setForm((current) => ({ ...current, [name]: value }));

  const submit = async (event) => {
    event.preventDefault();
    try {
      const response = await updateMutation.mutateAsync(toPatch(form));
      if (response?.data?.settings) setForm(toForm(response.data.settings));
    } catch {
      // Shown from updateMutation.error, field by field.
    }
  };

  const fieldError = (name) =>
    fieldErrors[name] ? (
      <Text size="1" color="red" role="alert">
        {t("clinicSettings.invalidField")}
      </Text>
    ) : null;

  return (
    <Card mt="5">
      <form onSubmit={submit} noValidate>
        <fieldset className="form-reset responsive-form" disabled={updateMutation.isPending}>
          {TEXT_FIELDS.map(({ name, label, hint, ...inputProps }) => (
            <Text as="label" key={name} className="form-field" size="2" weight="medium">
              {t(label)}
              <TextField.Root
                {...inputProps}
                name={name}
                value={form[name]}
                aria-invalid={fieldErrors[name] ? "true" : undefined}
                onChange={(event) => set(name, event.target.value)}
              />
              {hint && (
                <Text size="1" color="gray" weight="regular">
                  {t(hint)}
                </Text>
              )}
              {fieldError(name)}
            </Text>
          ))}
          <Text as="label" className="form-field form-field--full" size="2" weight="medium">
            {t("clinicSettings.address")}
            <TextArea
              name="address"
              value={form.address}
              aria-invalid={fieldErrors.address ? "true" : undefined}
              onChange={(event) => set("address", event.target.value)}
            />
            {fieldError("address")}
          </Text>
          <Flex direction="column" gap="1" className="form-field">
            <Text size="2" weight="medium" id="clinic-default-language">
              {t("clinicSettings.defaultLanguage")}
            </Text>
            <Select.Root value={form.defaultLanguage} onValueChange={(value) => set("defaultLanguage", value)}>
              <Select.Trigger aria-labelledby="clinic-default-language" />
              <Select.Content>
                {LANGUAGES.map(({ code, label }) => (
                  <Select.Item key={code} value={code}>
                    {label}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
            {fieldError("defaultLanguage")}
          </Flex>
          <Flex direction="column" gap="1" className="form-field">
            <Text size="2" weight="medium">
              {t("clinicSettings.timezone")}
            </Text>
            <Text size="2" color="gray" dir="ltr">
              {settings.timezone}
            </Text>
          </Flex>
          <Text as="label" size="2" className="form-field form-field--full">
            <Flex gap="2" align="center">
              <Checkbox
                checked={form.remindersEnabled}
                onCheckedChange={(checked) => set("remindersEnabled", checked === true)}
              />
              {t("clinicSettings.remindersEnabled")}
            </Flex>
          </Text>
          <Flex justify="end" className="form-field--full">
            <Button type="submit" loading={updateMutation.isPending}>
              {t("common.save")}
            </Button>
          </Flex>
        </fieldset>
      </form>
      {updateMutation.isSuccess && (
        <Text as="p" color="green" role="status" mt="3">
          {t("clinicSettings.saved")}
        </Text>
      )}
      {updateMutation.error && (
        <Text as="p" color="red" role="alert" mt="3">
          {getApiErrorMessage(updateMutation.error, t("common.error"), t)}
        </Text>
      )}
    </Card>
  );
};

// T42: the privacy notice per language. Saving with "new version" checked
// raises the version, so every patient must accept again before booking.
const PrivacyPolicySection = ({ policy }) => {
  const { t } = useTranslation();
  const updateMutation = useUpdateClinicSettings();
  const [texts, setTexts] = useState(() => ({
    fr: policy?.fr || "",
    en: policy?.en || "",
    ar: policy?.ar || "",
  }));
  const [bumpVersion, setBumpVersion] = useState(false);
  const version = policy?.version || 1;

  const submit = async (event) => {
    event.preventDefault();
    try {
      await updateMutation.mutateAsync({
        privacyPolicy: { ...texts, ...(bumpVersion ? { version: version + 1 } : {}) },
      });
      setBumpVersion(false);
    } catch {
      // Shown from updateMutation.error.
    }
  };

  return (
    <Card mt="5">
      <Heading size="4" as="h2" mb="1">
        {t("clinicSettings.privacyTitle")}
      </Heading>
      <Text as="p" size="2" color="gray" mb="3">
        {t("clinicSettings.privacyHint", { version })}
      </Text>
      <form onSubmit={submit} noValidate>
        <fieldset className="form-reset" disabled={updateMutation.isPending}>
          <Flex direction="column" gap="3">
            {LANGUAGES.map(({ code, label }) => (
              <Text as="label" key={code} size="2" weight="medium">
                {t("clinicSettings.privacyText", { language: label })}
                <TextArea
                  name={`privacy-${code}`}
                  dir={code === "ar" ? "rtl" : "ltr"}
                  rows={10}
                  maxLength={20000}
                  value={texts[code]}
                  onChange={(event) => setTexts((current) => ({ ...current, [code]: event.target.value }))}
                />
              </Text>
            ))}
            <Text as="label" size="2">
              <Flex gap="2" align="center">
                <Checkbox
                  checked={bumpVersion}
                  onCheckedChange={(checked) => setBumpVersion(checked === true)}
                />
                {t("clinicSettings.privacyNewVersion", { version: version + 1 })}
              </Flex>
            </Text>
            <Flex justify="end">
              <Button type="submit" loading={updateMutation.isPending}>
                {t("common.save")}
              </Button>
            </Flex>
          </Flex>
        </fieldset>
      </form>
      {updateMutation.isSuccess && (
        <Text as="p" color="green" role="status" mt="3">
          {t("clinicSettings.privacySaved")}
        </Text>
      )}
      {updateMutation.error && (
        <Text as="p" color="red" role="alert" mt="3">
          {getApiErrorMessage(updateMutation.error, t("common.error"), t)}
        </Text>
      )}
    </Card>
  );
};

const AdminSettingsPage = () => {
  const { t } = useTranslation();
  const settingsQuery = useClinicSettings();
  const settings = settingsQuery.data?.data?.settings;

  return (
    <section className="admin-settings page-container">
      <Heading size="7">{t("clinicSettings.title")}</Heading>
      <Text color="gray">{t("clinicSettings.description")}</Text>
      {settingsQuery.isPending && <LoadingState />}
      {settingsQuery.isError && (
        <ErrorState message={getApiErrorMessage(settingsQuery.error, t("common.error"), t)} />
      )}
      {settings && (
        <>
          <LogoSection currentUrl={settings.logo?.url} />
          <SettingsForm settings={settings} />
          <PrivacyPolicySection
            key={settings.privacyPolicy?.version || 1}
            policy={settings.privacyPolicy}
          />
        </>
      )}
    </section>
  );
};

export default AdminSettingsPage;
