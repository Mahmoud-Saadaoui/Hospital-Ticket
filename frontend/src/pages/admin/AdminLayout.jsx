import { Suspense } from "react";
import { Box, Flex, Heading, Text } from "@radix-ui/themes";
import { NavLink, Outlet } from "react-router-dom";
import { useTranslation } from "react-i18next";
import LoadingState from "../../components/common/LoadingState";

const AdminLayout = () => {
  const { t } = useTranslation();

  const links = [
    { to: "/admin", label: t("admin.dashboard") },
    { to: "/admin/doctors", label: t("admin.doctors") },
    { to: "/admin/specialties", label: t("admin.specialties") },
    { to: "/admin/staff", label: t("admin.staff") },
    { to: "/admin/admins", label: t("admin.admins") },
    { to: "/admin/users", label: t("admin.users") },
    { to: "/admin/appointments", label: t("admin.appointments") },
    { to: "/admin/audit", label: t("audit.title") },
    { to: "/admin/emails", label: t("failedEmails.title") },
    { to: "/admin/settings", label: t("clinicSettings.title") },
    { to: "/admin/hours", label: t("clinicHours.title") },
  ];

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar" aria-label={t("admin.navigation")}>
        <Flex direction="column" gap="4">
          <Box className="admin-sidebar__heading">
            <Heading size="5" as="h1">
              {t("header.admin")}
            </Heading>
            <Text size="2" color="gray">
              {t("admin.subtitle")}
            </Text>
          </Box>
          <nav className="admin-sidebar__nav">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === "/admin"}
                className={({ isActive }) =>
                  isActive
                    ? "admin-sidebar__link is-active"
                    : "admin-sidebar__link"
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </Flex>
      </aside>
      <main className="admin-main">
        <Suspense fallback={<LoadingState />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
};

export default AdminLayout;
