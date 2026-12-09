import { Navigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useAuth from "../../hooks/useAuth";

const StaffRoute = ({ children }) => {
  const { t } = useTranslation();
  const { isAuthenticated, isInitializing, isStaff, hasRole } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return <div role="status">{t("common.loading")}</div>;
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  if (!isStaff && !hasRole("admin")) {
    return <Navigate to="/" replace />;
  }
  return children;
};

export default StaffRoute;
