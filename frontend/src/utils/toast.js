// Tiny toast store, no dependency. Anything (a hook, the query client, a page)
// calls toast.success / toast.error; <Toaster/> renders the queue.
const DURATIONS = { success: 4000, info: 4000, error: 7000 };
const MAX_TOASTS = 4;

let toasts = [];
let nextId = 1;
const listeners = new Set();
const timers = new Map();

const emit = () => listeners.forEach((listener) => listener());

export const dismissToast = (id) => {
  clearTimeout(timers.get(id));
  timers.delete(id);
  const next = toasts.filter((item) => item.id !== id);
  if (next.length !== toasts.length) {
    toasts = next;
    emit();
  }
};

const show = (type, message) => {
  if (!message) return null;
  // The same message already on screen is not stacked twice.
  const existing = toasts.find((item) => item.type === type && item.message === message);
  if (existing) return existing.id;
  const id = nextId++;
  toasts = [...toasts, { id, type, message }].slice(-MAX_TOASTS);
  timers.set(id, setTimeout(() => dismissToast(id), DURATIONS[type]));
  emit();
  return id;
};

export const toast = {
  success: (message) => show("success", message),
  error: (message) => show("error", message),
  info: (message) => show("info", message),
};

export const subscribeToasts = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getToasts = () => toasts;

// Tests only.
export const resetToasts = () => {
  timers.forEach((timer) => clearTimeout(timer));
  timers.clear();
  toasts = [];
  emit();
};
