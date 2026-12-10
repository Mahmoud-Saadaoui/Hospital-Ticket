// Starts the local stack (unless E2E_BASE_URL points at a deployed one),
// seeds the data, and hands both to the tests through E2E_* variables.
//
// Deployed stack (for example the owner's compose stack with the SMTP sink as
// a service and the backend's EMAIL_HOST pointing at it):
//   E2E_BASE_URL=https://clinic.example  E2E_MAIL_URL=http://sink:8025
//   E2E_ADMIN_USERNAME=...  E2E_ADMIN_PASSWORD=...  npx playwright test
// It adds a specialty, a doctor and a staff account there, and sets the clinic
// hours to all day: use a throwaway stack.
const { startLocalStack } = require("./stack");
const { seed } = require("./seed");

module.exports = async () => {
  let stack;
  if (process.env.E2E_BASE_URL) {
    const missing = ["E2E_MAIL_URL", "E2E_ADMIN_USERNAME", "E2E_ADMIN_PASSWORD"].filter(
      (name) => !process.env[name]
    );
    if (missing.length) throw new Error(`E2E_BASE_URL is set; also set ${missing.join(", ")}`);
    stack = {
      baseURL: process.env.E2E_BASE_URL.replace(/\/$/, ""),
      mailURL: process.env.E2E_MAIL_URL.replace(/\/$/, ""),
      admin: { username: process.env.E2E_ADMIN_USERNAME, password: process.env.E2E_ADMIN_PASSWORD },
      stop: async () => {},
    };
  } else {
    stack = await startLocalStack();
  }

  try {
    const data = await seed(stack);
    Object.assign(process.env, {
      E2E_BASE_URL: stack.baseURL,
      E2E_MAIL_URL: stack.mailURL,
      E2E_RUN_ID: data.runId,
      E2E_DOCTOR_ID: data.doctor.id,
      E2E_DOCTOR_NAME: data.doctor.name,
      E2E_STAFF_USERNAME: data.staff.username,
      E2E_STAFF_PASSWORD: data.staff.password,
    });
  } catch (error) {
    await stack.stop();
    throw error;
  }

  return () => stack.stop();
};
