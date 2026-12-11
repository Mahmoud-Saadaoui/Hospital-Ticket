import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button, Dialog } from "@radix-ui/themes";
import DoctorForm from "../../components/doctors/DoctorForm";
import DoctorTable from "../../components/doctors/DoctorTable";
import Pagination from "../../components/common/Pagination";
import {
  useCreateDoctor,
  useDeleteDoctor,
  useDoctors,
  useUpdateDoctor,
  useReactivateDoctor,
  useSuspendDoctor,
} from "../../hooks/useDoctors";
import { useSpecialties } from "../../hooks/useSpecialties";
import { getApiErrorMessage, getApiErrorStatus } from "../../utils/apiError";

const getDoctorsFromResponse = (response) =>
  response?.data?.doctors || response?.doctors || [];

function AdminDoctorsPage() {
  const { t } = useTranslation();
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSpecialtyNeededOpen, setIsSpecialtyNeededOpen] = useState(false);
  const [doctorToDelete, setDoctorToDelete] = useState(null);
  const [page, setPage] = useState(1);
  const doctorsQuery = useDoctors(page, 10);
  const specialtiesQuery = useSpecialties();
  const specialtyData = specialtiesQuery.data?.data;
  // A doctor needs an active specialty: with none, "Add" explains that first.
  const hasNoSpecialty =
    specialtiesQuery.isSuccess && (specialtyData?.specialties || []).length === 0;
  const createMutation = useCreateDoctor();
  const updateMutation = useUpdateDoctor();
  const deleteMutation = useDeleteDoctor();
  const suspendMutation = useSuspendDoctor();
  const reactivateMutation = useReactivateDoctor();

  const doctors = getDoctorsFromResponse(doctorsQuery.data);
  const pagination = doctorsQuery.data?.data?.pagination;
  const queryStatus = getApiErrorStatus(doctorsQuery.error);
  const isEmpty = !doctorsQuery.isLoading && (doctors.length === 0 || queryStatus === 404);
  const mutation = selectedDoctor ? updateMutation : createMutation;
  const mutationError = mutation.error
    ? getApiErrorMessage(mutation.error, t("common.error"), t)
    : "";
  const statusMutation = suspendMutation.isPending || reactivateMutation.isPending;

  const handleSubmit = async (payload) => {
    try {
      if (selectedDoctor) {
        await updateMutation.mutateAsync({
          doctorId: selectedDoctor._id || selectedDoctor.id,
          payload,
        });
      } else {
        await createMutation.mutateAsync(payload);
      }
      setSelectedDoctor(null);
      setIsFormOpen(false);
      setPage(1);
    } catch {
      // The translated mutation error is displayed below the form.
    }
  };

  const handleFormOpenChange = (open) => {
    setIsFormOpen(open);

    if (!open) {
      setSelectedDoctor(null);
      createMutation.reset();
      updateMutation.reset();
    }
  };

  const handleDelete = (doctor) => {
    setDoctorToDelete(doctor);
    deleteMutation.reset();
  };

  const confirmDelete = async () => {
    const doctorId = doctorToDelete?._id || doctorToDelete?.id;

    if (!doctorId) {
      return;
    }

    try {
      await deleteMutation.mutateAsync(doctorId);
      if ((selectedDoctor?._id || selectedDoctor?.id) === doctorId) {
        setSelectedDoctor(null);
      }
      setDoctorToDelete(null);
    } catch {
      // The translated mutation error is displayed in the page state.
    }
  };

  return (
    <section className="admin-doctors page-container">
      <header className="admin-dashboard__header">
        <div>
          <p className="admin-dashboard__eyebrow">HOSPITAL / ADMIN</p>
          <h2>{t("patient.doctors")}</h2>
          <p>{t("admin.doctorsDescription")}</p>
        </div>
        <Button
          type="button"
          onClick={() => {
            setSelectedDoctor(null);
            createMutation.reset();
            updateMutation.reset();
            if (hasNoSpecialty) {
              setIsSpecialtyNeededOpen(true);
              return;
            }
            setIsFormOpen(true);
          }}
        >
          {t("doctor.create")}
        </Button>
      </header>

      <Dialog.Root open={isSpecialtyNeededOpen} onOpenChange={setIsSpecialtyNeededOpen}>
        <Dialog.Content maxWidth="450px">
          <Dialog.Title>{t("admin.needSpecialtyTitle")}</Dialog.Title>
          <Dialog.Description size="2" mb="4">
            {t("admin.needSpecialtyBody")}
          </Dialog.Description>
          <div className="responsive-actions">
            <Dialog.Close>
              <Button type="button" variant="soft" color="gray">
                {t("common.cancel")}
              </Button>
            </Dialog.Close>
            <Button asChild>
              <Link to="/admin/specialties">{t("admin.needSpecialtyAction")}</Link>
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Root>

      <Dialog.Root open={isFormOpen} onOpenChange={handleFormOpenChange}>
        <Dialog.Content maxWidth="650px">
          <Dialog.Title>
            {selectedDoctor ? t("doctor.update") : t("doctor.create")}
          </Dialog.Title>
          <Dialog.Description size="2" mb="4">
            {t("admin.doctorsDescription")}
          </Dialog.Description>
          <DoctorForm
            key={`${selectedDoctor?._id || selectedDoctor?.id || "new"}-${specialtyData?.config?.defaultSpecialtyId || specialtiesQuery.data?.data?.specialties?.[0]?._id || ""}`}
            doctor={selectedDoctor}
            specialties={specialtiesQuery.data?.data?.specialties || []}
            specialtyMode={specialtyData?.config?.specialtyMode}
            defaultSpecialtyId={specialtyData?.config?.defaultSpecialtyId}
            isSaving={mutation.isPending}
            errorMessage={mutationError}
            onSubmit={handleSubmit}
            onCancel={() => handleFormOpenChange(false)}
          />
        </Dialog.Content>
      </Dialog.Root>

      <Dialog.Root
        open={Boolean(doctorToDelete)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) {
            setDoctorToDelete(null);
            deleteMutation.reset();
          }
        }}
      >
        <Dialog.Content maxWidth="450px">
          <Dialog.Title>{t("common.delete")}</Dialog.Title>
          <Dialog.Description size="2" mb="4">
            {doctorToDelete
              ? t("admin.confirmDelete", { name: doctorToDelete.fullName })
              : ""}
          </Dialog.Description>

          {deleteMutation.error && (
            <p className="admin-state admin-state--error" role="alert">
              {getApiErrorMessage(
                deleteMutation.error,
                t("common.error"),
                t
              )}
            </p>
          )}

          <div className="responsive-actions">
            <Button
              type="button"
              variant="soft"
              onClick={() => {
                setDoctorToDelete(null);
                deleteMutation.reset();
              }}
              disabled={deleteMutation.isPending}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              color="red"
              onClick={confirmDelete}
              disabled={deleteMutation.isPending}
              aria-busy={deleteMutation.isPending}
            >
              {deleteMutation.isPending
                ? t("common.loading")
                : t("common.delete")}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Root>

      <section className="admin-list-section" aria-labelledby="doctor-list-title">
        <div className="admin-list-section__heading">
          <h2 id="doctor-list-title">{t("admin.doctorList")}</h2>
          {!doctorsQuery.isLoading && !doctorsQuery.isError && (
            <span>{doctors.length}</span>
          )}
        </div>

        {doctorsQuery.isLoading && (
          <p className="admin-state" role="status">
            {t("common.loading")}
          </p>
        )}

        {doctorsQuery.isError && queryStatus !== 404 && (
          <p className="admin-state admin-state--error" role="alert">
            {getApiErrorMessage(doctorsQuery.error, t("common.error"), t)}
          </p>
        )}

        {isEmpty && (
          <p className="admin-state" role="status">
            {t("admin.noDoctors")}
          </p>
        )}

        {!doctorsQuery.isLoading && !doctorsQuery.isError && doctors.length > 0 && (
          <>
            <DoctorTable
              doctors={doctors}
              onEdit={(doctor) => {
                setSelectedDoctor(doctor);
                createMutation.reset();
                updateMutation.reset();
                setIsFormOpen(true);
              }}
              onDelete={handleDelete}
              isDeleting={deleteMutation.isPending}
              isUpdatingStatus={statusMutation}
              onSuspend={(doctor) =>
                suspendMutation.mutate({
                  doctorId: doctor._id || doctor.id,
                  reason: "",
                })
              }
              onReactivate={(doctor) =>
                reactivateMutation.mutate(doctor._id || doctor.id)
              }
            />
            <Pagination pagination={pagination} onPageChange={setPage} />
          </>
        )}

        {deleteMutation.error && (
          <p className="admin-state admin-state--error" role="alert">
            {getApiErrorMessage(deleteMutation.error, t("common.error"), t)}
          </p>
        )}
      </section>
    </section>
  );
}

export default AdminDoctorsPage;
