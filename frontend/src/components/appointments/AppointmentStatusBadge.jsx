import { Badge } from "@radix-ui/themes";
import { useTranslation } from "react-i18next";
import { getStatusColor } from "../../utils/appointmentStatus";

const AppointmentStatusBadge = ({ status }) => {
  const { t } = useTranslation();
  if (!status) return null;
  return (
    <Badge color={getStatusColor(status)} size="2" data-testid="appointment-status">
      {t(`appointment.status.${status}`)}
    </Badge>
  );
};

export default AppointmentStatusBadge;
