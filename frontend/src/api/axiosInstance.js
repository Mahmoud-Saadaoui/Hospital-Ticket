import axios from "axios";

let accessToken = null;
let refreshPromise = null;

export const setAccessToken = (token) => {
  accessToken = token || null;
};

export const clearAccessToken = () => {
  accessToken = null;
};

const axiosInstance = axios.create({
  baseURL: "/api",
  withCredentials: true,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
  },
});

const refreshClient = axios.create({
  baseURL: "/api",
  withCredentials: true,
});

// The server rotates the refresh token on every /auth/refresh, so two parallel
// calls with the same cookie look like token reuse. All callers share one call.
export const shareRefresh = (doRefresh) => {
  if (!refreshPromise) {
    refreshPromise = Promise.resolve()
      .then(doRefresh)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
};

const isAuthRequest = (url = "") =>
  url.includes("/auth/login") ||
  url.includes("/auth/register") ||
  url.includes("/auth/refresh") ||
  url.includes("/auth/logout") ||
  url.includes("/auth/csrf");

const isAccessTokenExpired = (token) => {
  if (!token) {
    return false;
  }

  try {
    const encodedPayload = token.split(".")[1];
    if (!encodedPayload) {
      return false;
    }

    const payload = JSON.parse(
      window.atob(encodedPayload.replace(/-/g, "+").replace(/_/g, "/"))
    );

    return typeof payload.exp === "number" && payload.exp * 1000 <= Date.now();
  } catch {
    return false;
  }
};

const notifySessionExpired = () => {
  clearAccessToken();
  sessionStorage.setItem("session-expired", "1");
  window.dispatchEvent(new Event("auth:session-expired"));
};

axiosInstance.interceptors.request.use((config) => {
  if (accessToken && !config.skipAuth) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }

  if (typeof FormData !== "undefined" && config.data instanceof FormData) {
    delete config.headers["Content-Type"];
  }

  return config;
});

axiosInstance.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;

    const shouldRefresh =
      status === 401 ||
      (status === 403 && isAccessTokenExpired(accessToken));

    if (
      !shouldRefresh ||
      !originalRequest ||
      originalRequest._retry ||
      isAuthRequest(originalRequest.url) ||
      originalRequest.skipAuthRefresh
    ) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    const refreshAccessToken = async () => {
      const data = await shareRefresh(() =>
        refreshClient
          .get("/auth/csrf")
          .then((csrfResponse) =>
            refreshClient.get("/auth/refresh", {
              headers: {
                "X-CSRF-Token": csrfResponse.data?.data?.csrfToken,
              },
            })
          )
          .then((response) => response.data)
      );
      const nextToken = data?.data?.accessToken;

      if (!nextToken) {
        throw new Error("Refresh token response is invalid");
      }

      setAccessToken(nextToken);
      return nextToken;
    };

    try {
      const nextToken = await refreshAccessToken();
      originalRequest.headers.Authorization = `Bearer ${nextToken}`;
      return axiosInstance(originalRequest);
    } catch (refreshError) {
      notifySessionExpired();
      return Promise.reject(refreshError);
    }
  }
);

export default axiosInstance;
