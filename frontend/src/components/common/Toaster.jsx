import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import {
  CheckCircledIcon,
  Cross2Icon,
  ExclamationTriangleIcon,
  InfoCircledIcon,
} from "@radix-ui/react-icons";
import { dismissToast, getToasts, subscribeToasts } from "../../utils/toast";

const ICONS = {
  success: CheckCircledIcon,
  error: ExclamationTriangleIcon,
  info: InfoCircledIcon,
};

// Renders the toast queue (utils/toast.js). Errors are announced assertively.
const Toaster = () => {
  const { t } = useTranslation();
  const toasts = useSyncExternalStore(subscribeToasts, getToasts, getToasts);

  return (
    <div className="toaster" aria-label={t("toast.region")}>
      {toasts.map(({ id, type, message }) => {
        const Icon = ICONS[type] || InfoCircledIcon;
        return (
          <div
            key={id}
            className={`toast toast--${type}`}
            role={type === "error" ? "alert" : "status"}
          >
            <Icon className="toast__icon" width="18" height="18" aria-hidden="true" />
            <p className="toast__message">{message}</p>
            <button
              type="button"
              className="toast__close"
              aria-label={t("toast.close")}
              onClick={() => dismissToast(id)}
            >
              <Cross2Icon width="14" height="14" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export default Toaster;
