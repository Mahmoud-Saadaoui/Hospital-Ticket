import { useEffect } from "react";
import useClinic, { useClinicBranding } from "../../hooks/useClinic";
import LoadingState from "./LoadingState";

// The document title follows the clinic name in the current language (T27).
const ClinicTitle = () => {
  const { name } = useClinicBranding();
  useEffect(() => {
    document.title = name;
  }, [name]);
  return null;
};

// Holds rendering until the clinic timezone is known. If the request fails,
// the app renders with the default timezone rather than not at all.
const ClinicGate = ({ children }) => {
  const { isPending } = useClinic();
  if (isPending) return <LoadingState />;
  return (
    <>
      <ClinicTitle />
      {children}
    </>
  );
};

export default ClinicGate;
