import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useAuth from "../../hooks/useAuth";

const AdminRoute = ({ children }) => {
  const { t } = useTranslation();
  const { isAuthenticated, hasRole, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <div role="status" aria-live="polite">
        {t("common.loading", { defaultValue: "Loading..." })}
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (!hasRole("admin")) {
    return (
      <Navigate
        to="/"
        replace
        state={{ forbidden: true, from: location }}
      />
    );
  }

  return children || <Outlet />;
};

export default AdminRoute;
