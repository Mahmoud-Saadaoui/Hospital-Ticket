import axiosInstance, { clearAccessToken, shareRefresh } from "./axiosInstance";

let csrfToken = null;

const ensureCsrfToken = async () => {
  if (csrfToken) return csrfToken;

  const response = await axiosInstance.get("/auth/csrf", {
    skipAuth: true,
    skipAuthRefresh: true,
  });
  csrfToken = response.data?.data?.csrfToken || null;

  if (!csrfToken) {
    throw new Error("CSRF token response is invalid");
  }

  return csrfToken;
};

export const register = async ({ name, email, phone, password }) => {
  const response = await axiosInstance.post("/auth/register", {
    name,
    email,
    phone,
    password,
  });

  return response.data;
};

// `identifier` is an email (patients) or a username (staff, admin).
export const login = async ({ identifier, password }) => {
  const response = await axiosInstance.post("/auth/login", {
    identifier,
    password,
  });

  return response.data;
};

export const refresh = () =>
  shareRefresh(async () => {
    const token = await ensureCsrfToken();
    const response = await axiosInstance.get("/auth/refresh", {
      headers: { "X-CSRF-Token": token },
      skipAuth: true,
      skipAuthRefresh: true,
    });
    return response.data;
  });

export const logout = async () => {
  try {
    const token = await ensureCsrfToken();
    const response = await axiosInstance.post(
      "/auth/logout",
      {},
      {
        headers: { "X-CSRF-Token": token },
        skipAuth: true,
        skipAuthRefresh: true,
      }
    );

    return {
      status: response.status,
      data: response.data,
      succeeded:
        response.status === 204 ||
        (response.status === 200 &&
          response.data?.data?.title === "Logout success"),
    };
  } finally {
    csrfToken = null;
    clearAccessToken();
  }
};

export const changePassword = async ({ currentPassword, newPassword }) => {
  const response = await axiosInstance.post("/auth/password/change", {
    currentPassword,
    newPassword,
  });
  return response.data;
};
