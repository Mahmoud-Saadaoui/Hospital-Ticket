import { useTranslation } from "react-i18next";
import Workspace from "../../components/workspace/Workspace";

function AdminAppointmentsPage() {
  const { t } = useTranslation();

  return (
    <section className="admin-appointments page-container">
      <header className="admin-dashboard__header">
        <div>
          <p className="admin-dashboard__eyebrow">HOSPITAL / ADMIN</p>
          <h2>{t("admin.appointmentsTitle")}</h2>
          <p>{t("admin.appointmentsDescription")}</p>
        </div>
      </header>
      <Workspace />
    </section>
  );
}

export default AdminAppointmentsPage;
