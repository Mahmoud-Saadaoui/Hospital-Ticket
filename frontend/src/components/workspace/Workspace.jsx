import { useCallback, useEffect, useState } from "react";
import { Button, Callout } from "@radix-ui/themes";
import { PlusIcon } from "@radix-ui/react-icons";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useAuth from "../../hooks/useAuth";
import { useWorkspace } from "../../hooks/useWorkspace";
import { useSpecialties } from "../../hooks/useSpecialties";
import { useDoctorsBySpecialty } from "../../hooks/useDoctors";
import { useCancelAppointment } from "../../hooks/useAppointments";
import { useCheckInAppointment } from "../../hooks/useScan";
import { usePrintAppointment } from "../../hooks/usePrint";
import { useResendTicket } from "../../hooks/useTicket";
import { getApiErrorMessage } from "../../utils/apiError";
import { getClinicDateKey } from "../../utils/date";
import Pagination from "../common/Pagination";
import WalkInPanel from "../walkIn/WalkInPanel";
import CancelAppointmentDialog from "./CancelAppointmentDialog";
import CompleteDialog from "./CompleteDialog";
import PrintableTicket from "./PrintableTicket";
import WorkspaceFilters from "./WorkspaceFilters";
import WorkspaceSearch from "./WorkspaceSearch";
import WorkspaceStatusTabs from "./WorkspaceStatusTabs";
import WorkspaceTable from "./WorkspaceTable";

const PAGE_SIZE = 50;
const DOCTOR_OPTIONS_LIMIT = 50;
// T58: how long a newly booked row stays highlighted.
const HIGHLIGHT_MS = 4000;

const today = () => getClinicDateKey(new Date());

/**
 * Appointment workspace shared by the staff dashboard and the admin list:
 * counts by status, filters, and row actions. The backend scopes the rows.
 */
function Workspace() {
  const { t } = useTranslation();
  const { user, hasRole } = useAuth();
  // T40: "?q=<code>" (from the failed-email list) searches all dates for it.
  const [searchParams, setSearchParams] = useSearchParams();
  // T57: a search spans every date; the day is kept so clearing it returns there.
  const [filters, setFilters] = useState(() => ({
    date: today(),
    status: "",
    specialtyId: "",
    doctorId: "",
    q: searchParams.get("q") || "",
  }));
  const searching = Boolean(filters.q);
  const todayKey = today();
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [completeTarget, setCompleteTarget] = useState(null);
  const [notice, setNotice] = useState(null);
  const [pendingId, setPendingId] = useState(null);
  const [printPayload, setPrintPayload] = useState(null);
  // T58: the walk-in panel ({ profile } or null); "?walkIn=1" (old /staff/walk-ins) opens it.
  const [walkIn, setWalkIn] = useState(() =>
    searchParams.get("walkIn") ? { profile: null } : null
  );
  const [highlightId, setHighlightId] = useState(null);

  useEffect(() => {
    if (!highlightId) return undefined;
    const timer = window.setTimeout(() => setHighlightId(null), HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  const specialtiesQuery = useSpecialties();
  const specialties = specialtiesQuery.data?.data?.specialties || [];
  const config = specialtiesQuery.data?.data?.config;
  const isSingle = config?.specialtyMode === "single";
  const allowedSpecialties =
    hasRole("admin") || isSingle
      ? specialties
      : specialties.filter((specialty) => user?.specialtyIds?.includes(specialty._id));
  const doctorSpecialtyId =
    filters.specialtyId ||
    (isSingle ? config?.defaultSpecialtyId || specialties[0]?._id : null) ||
    (allowedSpecialties.length === 1 ? allowedSpecialties[0]._id : null);
  const doctorsQuery = useDoctorsBySpecialty(doctorSpecialtyId, 1, DOCTOR_OPTIONS_LIMIT);
  const doctors = doctorSpecialtyId ? doctorsQuery.data?.data?.doctors || [] : [];

  const workspaceQuery = useWorkspace({
    ...filters,
    date: searching ? "" : filters.date,
    page,
    limit: PAGE_SIZE,
  });
  const data = workspaceQuery.data?.data;
  const items = data?.items || [];
  const counts = data?.counts || {};
  const pagination = data?.pagination;

  const checkInMutation = useCheckInAppointment();
  const cancelMutation = useCancelAppointment();
  const printMutation = usePrintAppointment();
  const resendMutation = useResendTicket();

  const changeFilters = useCallback((changes) => {
    setFilters((current) => ({ ...current, ...changes }));
    setPage(1);
  }, []);
  const search = useCallback((q) => changeFilters({ q }), [changeFilters]);

  const closeWalkIn = () => {
    setWalkIn(null);
    if (searchParams.has("walkIn")) {
      const next = new URLSearchParams(searchParams);
      next.delete("walkIn");
      setSearchParams(next, { replace: true });
    }
  };

  // Show the day of the new appointment, where its row is highlighted.
  const onWalkInBooked = (appointment) => {
    closeWalkIn();
    setNotice({ color: "green", text: t("walkIn.success") });
    if (!appointment?._id) return;
    const when = appointment.appointmentDateUtc || appointment.appointmentDate;
    changeFilters({ q: "", status: "", ...(when ? { date: getClinicDateKey(new Date(when)) } : {}) });
    setHighlightId(appointment._id);
  };

  const showError = (error) =>
    setNotice({ color: "red", text: getApiErrorMessage(error, t("common.error"), t) });

  const run = async (appointment, task, successKey) => {
    setPendingId(appointment._id);
    setNotice(null);
    try {
      await task();
      if (successKey) setNotice({ color: "green", text: t(successKey) });
      return true;
    } catch (error) {
      showError(error);
      return false;
    } finally {
      setPendingId(null);
    }
  };

  const onAction = (type, appointment) => {
    if (type === "newAppointment") {
      const { profileId, name, phone } = appointment.patient || {};
      if (profileId) setWalkIn({ profile: { _id: profileId, name, phone } });
      return null;
    }
    if (type === "cancel") {
      setNotice(null);
      setCancelTarget(appointment);
      return null;
    }
    if (type === "complete") {
      setNotice(null);
      setCompleteTarget({
        id: appointment._id,
        patientName: appointment.patient?.name,
        doctorId: appointment.doctor?._id,
        specialtyId: appointment.specialty?._id,
      });
      return null;
    }
    if (type === "checkIn") {
      return run(
        appointment,
        () => checkInMutation.mutateAsync({ appointmentId: appointment._id }),
        "workspace.checkedIn"
      );
    }
    if (type === "resend") {
      return run(appointment, () => resendMutation.mutateAsync(appointment._id), "workspace.resent");
    }
    if (type === "print") {
      return run(appointment, async () => {
        const response = await printMutation.mutateAsync({
          appointmentId: appointment._id,
          reason: "Workspace print",
        });
        setPrintPayload(response?.data?.print || null);
        window.setTimeout(() => window.print(), 0);
      });
    }
    return null;
  };

  const confirmCancel = async (reason) => {
    const target = cancelTarget;
    const done = await run(
      target,
      () => cancelMutation.mutateAsync({ appointmentId: target._id, reason }),
      "workspace.cancelled"
    );
    if (done) setCancelTarget(null);
    return done;
  };

  return (
    <div className="workspace">
      <div className="workspace-head">
        <WorkspaceSearch value={filters.q} onSearch={search} />
        <div className="workspace-head__actions">
          <Button size="3" onClick={() => setWalkIn({ profile: null })}>
            <PlusIcon aria-hidden="true" /> {t("walkIn.open")}
          </Button>
          <Button asChild size="3" variant="soft">
            <Link to="/staff/scanner">{t("scanner.open")}</Link>
          </Button>
        </div>
      </div>

      <WorkspaceFilters
        filters={filters}
        onChange={changeFilters}
        today={todayKey}
        onClearSearch={() => changeFilters({ q: "" })}
        specialties={allowedSpecialties}
        showSpecialty={!isSingle}
        doctors={doctors}
        doctorsEnabled={Boolean(doctorSpecialtyId)}
      />

      <WorkspaceStatusTabs
        counts={counts}
        value={filters.status}
        onChange={(status) => changeFilters({ status })}
      />

      {notice && (
        <Callout.Root color={notice.color} role={notice.color === "red" ? "alert" : "status"}>
          <Callout.Text>{notice.text}</Callout.Text>
        </Callout.Root>
      )}

      {workspaceQuery.isLoading && (
        <p className="admin-state" role="status">{t("common.loading")}</p>
      )}
      {workspaceQuery.isError && (
        <p className="admin-state admin-state--error" role="alert">
          {getApiErrorMessage(workspaceQuery.error, t("common.error"), t)}
        </p>
      )}
      {workspaceQuery.isSuccess && items.length === 0 && (
        <p className="admin-state" role="status">{t("workspace.empty")}</p>
      )}
      {workspaceQuery.isSuccess && items.length > 0 && (
        <WorkspaceTable
          appointments={items}
          showSpecialty={!isSingle}
          timeOnly={!searching}
          showNow={!searching && filters.date === todayKey}
          pendingId={pendingId}
          highlightId={highlightId}
          canBookAgain={searching}
          onAction={onAction}
        />
      )}
      {pagination && (
        <Pagination
          pagination={{
            page: pagination.page,
            pages: pagination.totalPages,
            hasPreviousPage: pagination.page > 1,
            hasNextPage: pagination.page < pagination.totalPages,
          }}
          onPageChange={setPage}
        />
      )}

      <CancelAppointmentDialog
        appointment={cancelTarget}
        isPending={cancelMutation.isPending}
        errorMessage={notice?.color === "red" ? notice.text : null}
        onConfirm={confirmCancel}
        onClose={() => {
          setCancelTarget(null);
          setNotice(null);
        }}
      />
      {completeTarget && (
        <CompleteDialog
          appointment={completeTarget}
          onCompleted={() => setNotice({ color: "green", text: t("workspace.completed") })}
          onClose={() => setCompleteTarget(null)}
        />
      )}
      {walkIn && (
        <WalkInPanel
          initialProfile={walkIn.profile}
          onClose={closeWalkIn}
          onBooked={onWalkInBooked}
        />
      )}
      <PrintableTicket payload={printPayload} />
    </div>
  );
}

export default Workspace;
