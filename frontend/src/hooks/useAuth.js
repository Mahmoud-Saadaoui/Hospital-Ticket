import { createContext, useContext } from "react";

// The context object lives here (not in AuthContext.jsx) so that file only
// exports the AuthProvider component, as React Fast Refresh requires.
export const AuthContext = createContext(null);

const useAuth = () => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
};

export default useAuth;
