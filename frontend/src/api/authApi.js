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

// `locale` picks the language of the verification email. `acceptPrivacy`
// must be true (T42), or the API answers CONSENT_REQUIRED.
export const register = async ({ name, email, phone, password, locale, acceptPrivacy }) => {
  const response = await axiosInstance.post("/auth/register", {
    name,
    email,
    phone,
    password,
    locale,
    acceptPrivacy: acceptPrivacy === true,
  });

  return response.data;
};

export const verifyEmail = async ({ token }) => {
  const response = await axiosInstance.post(
    "/auth/email/verify",
    { token },
    { skipAuth: true, skipAuthRefresh: true }
  );
  return response.data;
};

// The answer is the same whether or not an email was sent.
export const resendVerificationEmail = async ({ email, locale }) => {
  const response = await axiosInstance.post(
    "/auth/email/resend",
    { email, locale },
    { skipAuth: true, skipAuthRefresh: true }
  );
  return response.data;
};

// The answer is the same whether or not an email was sent. `identifier` is an
// email, or an admin's username.
export const forgotPassword = async ({ identifier, locale }) => {
  const response = await axiosInstance.post(
    "/auth/password/forgot",
    { identifier, locale },
    { skipAuth: true, skipAuthRefresh: true }
  );
  return response.data;
};

export const resetPassword = async ({ token, password }) => {
  const response = await axiosInstance.post(
    "/auth/password/reset",
    { token, password },
    { skipAuth: true, skipAuthRefresh: true }
  );
  return response.data;
};

// T56: activates the account offered in a walk-in ticket email.
export const acceptInvite = async ({ token, password, acceptPrivacy }) => {
  const response = await axiosInstance.post(
    "/auth/invite/accept",
    { token, password, acceptPrivacy: acceptPrivacy === true },
    { skipAuth: true, skipAuthRefresh: true }
  );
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

// T37: `credential` is the Google ID token from Google Identity Services.
// `acceptPrivacy` matters only when the sign-in creates the account (T42).
export const googleLogin = async ({ credential, acceptPrivacy = false }) => {
  const response = await axiosInstance.post(
    "/auth/google",
    { credential, acceptPrivacy: acceptPrivacy === true },
    { skipAuth: true, skipAuthRefresh: true }
  );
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
