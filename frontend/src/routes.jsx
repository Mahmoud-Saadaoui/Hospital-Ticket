import { lazy } from "react";
import App from "./App.jsx";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Profile from "./pages/Profile";
import NotFound from "./pages/NotFound";
import DoctorsPage from "./pages/patient/DoctorsPage";
import DoctorDetailsPage from "./pages/patient/DoctorDetailsPage";
import AppointmentsPage from "./pages/patient/AppointmentsPage";
import AppointmentDetailsPage from "./pages/patient/AppointmentDetailsPage";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";
import { useTranslation } from "react-i18next";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import useAuth from "./hooks/useAuth";
import AdminRoute from "./components/auth/AdminRoute";
import StaffRoute from "./components/auth/StaffRoute";
import VerifyEmailPage from "./pages/VerifyEmailPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import AcceptInvitePage from "./pages/AcceptInvitePage";
import PrivacyPage from "./pages/PrivacyPage";
import PublicTicketPage from "./pages/PublicTicketPage";

// Admin and staff areas load on demand, so patients never download them.
const AdminLayout = lazy(() => import("./pages/admin/AdminLayout"));
const AdminDashboardPage = lazy(() => import("./pages/admin/AdminDashboardPage"));
const AdminDoctorsPage = lazy(() => import("./pages/admin/AdminDoctorsPage"));
const AdminUsersPage = lazy(() => import("./pages/admin/AdminUsersPage"));
const DoctorPatientsPage = lazy(() => import("./pages/admin/DoctorPatientsPage"));
const AdminAppointmentsPage = lazy(() => import("./pages/admin/AdminAppointmentsPage"));
const AdminSpecialtiesPage = lazy(() => import("./pages/admin/AdminSpecialtiesPage"));
const AdminStaffPage = lazy(() => import("./pages/admin/AdminStaffPage"));
const AdminAdminsPage = lazy(() => import("./pages/admin/AdminAdminsPage"));
const AdminAuditPage = lazy(() => import("./pages/admin/AdminAuditPage"));
const AdminFailedEmailsPage = lazy(() => import("./pages/admin/AdminFailedEmailsPage"));
const AdminSettingsPage = lazy(() => import("./pages/admin/AdminSettingsPage"));
const AdminHoursPage = lazy(() => import("./pages/admin/AdminHoursPage"));
const AdminDoctorSchedulePage = lazy(() => import("./pages/admin/AdminDoctorSchedulePage"));
const StaffDashboardPage = lazy(() => import("./pages/StaffDashboardPage"));
const StaffScannerPage = lazy(() => import("./pages/StaffScannerPage"));
const WalkInPage = lazy(() => import("./pages/WalkInPage"));

function Router() {
  const { t } = useTranslation();
  const { isAuthenticated, isInitializing } = useAuth();

  const publicElement = (element) => {
    if (isInitializing) {
      return (
        <div role="status" aria-live="polite">
          {t("common.loading", { defaultValue: "Loading..." })}
        </div>
      );
    }

    return isAuthenticated ? <Navigate to="/" replace /> : element;
  };

  const router = createBrowserRouter([
    {
      path: "/",
      element: <App />,
      children: [
        { index: true, element: <Home /> },
        { path: "/doctors", element: <DoctorsPage /> },
        { path: "/doctors/:id", element: <DoctorDetailsPage /> },
        {
          path: "/appointments",
          element: (
            <ProtectedRoute>
              <AppointmentsPage />
            </ProtectedRoute>
          ),
        },
        {
          path: "/appointments/:id",
          element: (
            <ProtectedRoute>
              <AppointmentDetailsPage />
            </ProtectedRoute>
          ),
        },
        { 
          path: "/login",
          element: publicElement(<Login />),
        },
        {
          path: "/register",
          element: publicElement(<Register />),
        },
        // Open whether or not the user is logged in: the link comes from an email.
        { path: "/verify-email", element: <VerifyEmailPage /> },
        {
          path: "/forgot-password",
          element: publicElement(<ForgotPasswordPage />),
        },
        // Open while logged in too: the link comes from an email.
        { path: "/reset-password", element: <ResetPasswordPage /> },
        // T56: the walk-in ticket email links here.
        { path: "/accept-invite", element: <AcceptInvitePage /> },
        { path: "/privacy", element: <PrivacyPage /> },
        // T55: the printed QR opens this read-only page, logged in or not.
        { path: "/t/:token", element: <PublicTicketPage /> },
        {
          path: "/profile",
          element: (
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          ),
        },
        {
          path: "/staff",
          element: (
            <StaffRoute>
              <StaffDashboardPage />
            </StaffRoute>
          ),
        },
        {
          path: "/staff/doctors/:id/patients",
          element: (
            <StaffRoute>
              <DoctorPatientsPage backTo="/staff" />
            </StaffRoute>
          ),
        },
        {
          path: "/staff/scanner",
          element: (
            <StaffRoute>
              <StaffScannerPage />
            </StaffRoute>
          ),
        },
        {
          path: "/staff/walk-ins",
          element: (
            <StaffRoute>
              <WalkInPage />
            </StaffRoute>
          ),
        },
        {
          path: "/admin",
          element: (
            <AdminRoute>
              <AdminLayout />
            </AdminRoute>
          ),
          children: [
            { index: true, element: <AdminDashboardPage /> },
            { path: "doctors", element: <AdminDoctorsPage /> },
            { path: "specialties", element: <AdminSpecialtiesPage /> },
            { path: "staff", element: <AdminStaffPage /> },
            { path: "admins", element: <AdminAdminsPage /> },
            { path: "audit", element: <AdminAuditPage /> },
            { path: "emails", element: <AdminFailedEmailsPage /> },
            { path: "settings", element: <AdminSettingsPage /> },
            { path: "hours", element: <AdminHoursPage /> },
            { path: "doctors/:id/patients", element: <DoctorPatientsPage /> },
            { path: "doctors/:id/schedule", element: <AdminDoctorSchedulePage /> },
            { path: "users", element: <AdminUsersPage /> },
            { path: "appointments", element: <AdminAppointmentsPage /> },
          ],
        },
        { path: "/*", element: <NotFound /> },
      ],
    },
  ]);

  return <RouterProvider router={router} />;
}

export default Router;
