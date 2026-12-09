import useClinic from "../../hooks/useClinic";
import LoadingState from "./LoadingState";

// Holds rendering until the clinic timezone is known. If the request fails,
// the app renders with the default timezone rather than not at all.
const ClinicGate = ({ children }) => {
  const { isPending } = useClinic();
  if (isPending) return <LoadingState />;
  return children;
};

export default ClinicGate;
