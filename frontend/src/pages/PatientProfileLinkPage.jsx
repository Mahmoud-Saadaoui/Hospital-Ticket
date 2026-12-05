import { useState } from "react";
import { Button, Card, Text, TextField } from "@radix-ui/themes";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { usePatientProfileLink } from "../hooks/usePatientProfileLink";
import { getApiErrorMessage } from "../utils/apiError";

const PatientProfileLinkPage = () => {
  const { t } = useTranslation();
  const { id: patientProfileId } = useParams();
  const [userId, setUserId] = useState("");
  const [attestation, setAttestation] = useState("");
  const mutation = usePatientProfileLink();

  const submit = async (event) => {
    event.preventDefault();
    await mutation.mutateAsync({ patientProfileId, userId, attestation });
  };

  return (
    <section className="page-container">
      <h1>{t("patientLink.title")}</h1>
      <p>{t("patientLink.warning")}</p>
      <Card>
        <form className="responsive-form" onSubmit={submit}>
          <label>
            {t("patientLink.userId")}
            <TextField.Root value={userId} onChange={(event) => setUserId(event.target.value)} required />
          </label>
          <label>
            {t("patientLink.attestation")}
            <textarea value={attestation} onChange={(event) => setAttestation(event.target.value)} required />
          </label>
          <Button type="submit" disabled={mutation.isPending}>
            {t("patientLink.confirm")}
          </Button>
        </form>
      </Card>
      {mutation.error && (
        <Text color="red" role="alert">
          {getApiErrorMessage(mutation.error, t("common.error"), t)}
        </Text>
      )}
      {mutation.isSuccess && <Text color="green">{t("patientLink.success")}</Text>}
    </section>
  );
};

export default PatientProfileLinkPage;
