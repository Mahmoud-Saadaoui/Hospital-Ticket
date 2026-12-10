// T37: loads Google Identity Services once. The CSP (set by the proxy) must
// allow this script and https://accounts.google.com/gsi/ frames and requests.
export const GOOGLE_IDENTITY_SRC = "https://accounts.google.com/gsi/client";

let loading = null;

export const loadGoogleIdentity = () => {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GOOGLE_IDENTITY_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () =>
      window.google?.accounts?.id
        ? resolve(window.google.accounts.id)
        : reject(new Error("Google Identity Services did not load"));
    script.onerror = () => reject(new Error("Google Identity Services did not load"));
    document.head.appendChild(script);
  }).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
};
