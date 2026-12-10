// Seeds the smoke-test data through the admin API (T52): clinic hours open all
// day, one specialty, one doctor with 10-minute slots every day, and one staff
// account. Names carry a run id, so it also works on a stack that already has
// data (E2E_BASE_URL). Returns what the scenario needs.
const crypto = require("node:crypto");

const ALL_DAY = { start: "00:00", end: "23:59" };
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

const apiClient = (baseURL) => {
  let token = null;
  const call = async (method, path, body) => {
    const response = await fetch(`${baseURL}/api${path}`, {
      method,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await response.json().catch(() => null);
    if (!response.ok) {
      // The code only: never echo a body that could carry credentials.
      throw new Error(`${method} ${path} failed: ${response.status} ${json?.data?.code || ""}`);
    }
    return json?.data;
  };
  return {
    call,
    login: async (identifier, password) => {
      token = (await call("POST", "/auth/login", { identifier, password })).accessToken;
    },
  };
};

const seed = async ({ baseURL, admin }) => {
  const runId = crypto.randomBytes(3).toString("hex");
  const api = apiClient(baseURL);
  await api.login(admin.username, admin.password);

  await api.call("PUT", "/clinic/hours", {
    weeklyHours: WEEKDAYS.map((weekday) => ({ weekday, open: ALL_DAY.start, close: ALL_DAY.end })),
  });

  const { specialty } = await api.call("POST", "/specialties", {
    key: `e2e-${runId}`,
    name: { fr: `Médecine E2E ${runId}`, en: `E2E Medicine ${runId}`, ar: `طب E2E ${runId}` },
  });

  const doctorName = `Dr E2E ${runId}`;
  const { doctor } = await api.call("POST", "/doctor/new", {
    fullName: doctorName,
    specialtyId: specialty._id,
  });

  await api.call("PUT", `/doctor/${doctor._id}/schedule`, {
    weeklySchedule: WEEKDAYS.map((weekday) => ({ weekday, ...ALL_DAY })),
    slotDurationMinutes: 10,
  });

  const staff = {
    username: `e2e-staff-${runId}`,
    password: `E2e-${crypto.randomBytes(12).toString("base64url")}9!`,
  };
  await api.call("POST", "/users/staff", {
    name: `E2E Staff ${runId}`,
    username: staff.username,
    password: staff.password,
    specialtyIds: [specialty._id],
  });

  return { runId, doctor: { id: String(doctor._id), name: doctorName }, staff };
};

module.exports = { seed };
