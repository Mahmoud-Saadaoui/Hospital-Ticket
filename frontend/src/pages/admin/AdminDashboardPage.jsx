import { Badge, Flex, Heading, Text } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useAdminOverview } from "../../hooks/useWorkspace";
import { getApiErrorMessage } from "../../utils/apiError";
import { getStatusColor } from "../../utils/appointmentStatus";
import { getSpecialtyDisplayName } from "../../utils/specialtyUi";
import ErrorState from "../../components/common/ErrorState";
import ScheduleConflictsPanel from "../../components/schedule/ScheduleConflictsPanel";

const STATUSES = ["booked", "checked_in", "completed", "cancelled", "no_show"];

// Where the admin fixes each missing setup step.
const CHECKLIST_LINKS = {
  settings: "/admin/settings",
  logo: "/admin/settings",
  hours: "/admin/hours",
  specialties: "/admin/specialties",
  doctors: "/admin/doctors",
  staff: "/admin/staff",
  privacy: "/admin/settings",
};

// A clinic-local "YYYY-MM-DD" shown as a short weekday and date.
const formatDayKey = (dateKey, language) =>
  new Intl.DateTimeFormat(language, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${dateKey}T12:00:00Z`));

const SetupChecklist = ({ checklist }) => {
  const { t } = useTranslation();
  if (!checklist || checklist.complete) return null;
  return (
    <section className="admin-overview__section" aria-labelledby="setup-checklist-title">
      <Heading as="h3" size="4" id="setup-checklist-title">
        {t("overview.checklistTitle")}
      </Heading>
      <Text as="p" color="gray" size="2">
        {t("overview.checklistHint")}
      </Text>
      <ul className="admin-checklist">
        {checklist.items.map((item) => (
          <li className="admin-checklist__item" key={item.key} data-testid={`checklist-${item.key}`}>
            <Badge color={item.done ? "green" : "orange"}>
              {item.done ? t("overview.done") : t("overview.missing")}
            </Badge>
            <Text>{t(`overview.checklist.${item.key}`)}</Text>
            {!item.done && CHECKLIST_LINKS[item.key] && (
              <Link className="admin-checklist__link" to={CHECKLIST_LINKS[item.key]}>
                {t("overview.fix")}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

const TodaySection = ({ today }) => {
  const { t, i18n } = useTranslation();
  return (
    <section className="admin-overview__section" aria-labelledby="overview-today-title">
      <Heading as="h3" size="4" id="overview-today-title">
        {t("overview.todayTitle", { count: today.counts.total })}
      </Heading>
      <div className="admin-metrics">
        {STATUSES.map((status) => (
          <div className="admin-metric" key={status} data-testid={`today-${status}`}>
            <Flex direction="column" gap="2">
              <Badge color={getStatusColor(status)}>{t(`appointment.status.${status}`)}</Badge>
              <Text size="7" weight="bold">
                {today.counts[status]}
              </Text>
            </Flex>
          </div>
        ))}
      </div>
      {today.bySpecialty.length > 0 && (
        <table className="admin-overview__table">
          <caption>{t("overview.bySpecialty")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("workspace.specialty")}</th>
              {STATUSES.map((status) => (
                <th scope="col" key={status}>
                  {t(`appointment.status.${status}`)}
                </th>
              ))}
              <th scope="col">{t("overview.total")}</th>
            </tr>
          </thead>
          <tbody>
            {today.bySpecialty.map((row) => (
              <tr key={row.specialty?._id || "none"}>
                <th scope="row">
                  {row.specialty
                    ? getSpecialtyDisplayName(row.specialty, i18n.language)
                    : t("overview.noSpecialty")}
                </th>
                {STATUSES.map((status) => (
                  <td key={status}>{row.counts[status]}</td>
                ))}
                <td>{row.counts.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
};

const LoadSection = ({ days }) => {
  const { t, i18n } = useTranslation();
  const max = Math.max(1, ...days.map((day) => day.count));
  return (
    <section className="admin-overview__section" aria-labelledby="overview-load-title">
      <Heading as="h3" size="4" id="overview-load-title">
        {t("overview.loadTitle")}
      </Heading>
      <ul className="admin-load">
        {days.map((day) => (
          <li className="admin-load__day" key={day.date} data-testid={`load-${day.date}`}>
            <Text size="2" className="admin-load__label">
              {formatDayKey(day.date, i18n.language)}
            </Text>
            <span className="admin-load__bar" aria-hidden="true">
              <span style={{ inlineSize: `${(day.count / max) * 100}%` }} />
            </span>
            <Text size="2" weight="bold">
              {day.count}
            </Text>
          </li>
        ))}
      </ul>
    </section>
  );
};

const NoShowSection = ({ noShow }) => {
  const { t, i18n } = useTranslation();
  const rate =
    noShow.rate === null
      ? "—"
      : new Intl.NumberFormat(i18n.language, { style: "percent", maximumFractionDigits: 1 }).format(
          noShow.rate
        );
  return (
    <section className="admin-overview__section" aria-labelledby="overview-noshow-title">
      <Heading as="h3" size="4" id="overview-noshow-title">
        {t("overview.noShowTitle", { days: noShow.days })}
      </Heading>
      <Text as="p" size="7" weight="bold" data-testid="no-show-rate">
        {rate}
      </Text>
      <Text as="p" color="gray" size="2">
        {noShow.total
          ? t("overview.noShowDetail", { noShow: noShow.noShow, total: noShow.total })
          : t("overview.noShowEmpty")}
      </Text>
    </section>
  );
};

const AdminDashboardPage = () => {
  const { t } = useTranslation();
  const query = useAdminOverview();
  const overview = query.data?.data;

  return (
    <div className="admin-dashboard">
      <Flex className="admin-dashboard__header" direction="column" gap="2">
        <Heading size={{ initial: "7", sm: "8" }} as="h2">
          {t("admin.dashboard")}
        </Heading>
        <Text color="gray">{t("admin.subtitle")}</Text>
      </Flex>

      {query.isLoading && (
        <div className="admin-state" role="status" aria-live="polite">
          <Text>{t("common.loading")}</Text>
        </div>
      )}

      {query.isError && (
        <ErrorState message={getApiErrorMessage(query.error, t("errors.generic"), t)} />
      )}

      {overview && (
        <>
          <SetupChecklist checklist={overview.checklist} />
          <TodaySection today={overview.today} />
          <LoadSection days={overview.next7Days} />
          <NoShowSection noShow={overview.noShow} />
        </>
      )}

      <ScheduleConflictsPanel />
    </div>
  );
};

export default AdminDashboardPage;
