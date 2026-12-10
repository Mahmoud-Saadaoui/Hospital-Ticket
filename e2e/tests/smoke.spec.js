// T52 smoke scenario: register → verify the email → book → staff logs in by
// username → scan → check in → complete with a follow-up → the patient sees
// the new ticket. Data comes from global-setup.js (E2E_* variables).
const { test, expect } = require("@playwright/test");

const env = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (run through playwright.config.js)`);
  return value;
};

test.use({ baseURL: env("E2E_BASE_URL") });

// The UI language comes from localStorage; pin it so the selectors match.
const englishContext = async (browser) => {
  const context = await browser.newContext();
  await context.addInitScript(() => window.localStorage.setItem("i18nextLng", "en"));
  return context;
};

const waitForVerificationLink = async (email) => {
  const mailURL = env("E2E_MAIL_URL");
  let link = null;
  await expect
    .poll(
      async () => {
        const response = await fetch(`${mailURL}/messages?to=${encodeURIComponent(email)}`);
        const { messages } = await response.json();
        for (const message of messages) {
          const match = /https?:\/\/[^\s"'<>]+\/verify-email\?token=[^\s"'<>]+/.exec(
            `${message.text}\n${message.html}`
          );
          if (match) link = match[0].replace(/&amp;/g, "&");
        }
        return link;
      },
      { message: "verification email in the SMTP sink", timeout: 30_000 }
    )
    .not.toBeNull();
  return link;
};

const ticketTokens = async (page) =>
  (await page.getByTestId("appointment-ticket").allInnerTexts()).map((text) => text.trim()).filter(Boolean);

// Picks the first date of a SlotPicker, then its first time.
const pickFirstSlot = async (scope) => {
  const dates = scope.getByRole("group", { name: "Appointment date" }).getByRole("button");
  await dates.first().click();
  const times = scope.getByRole("group", { name: "Time" }).getByRole("button");
  await times.first().click();
  await expect(times.first()).toHaveAttribute("aria-pressed", "true");
};

test("patient books, staff scans and completes with a follow-up, patient sees the new ticket", async ({
  browser,
}) => {
  const runId = env("E2E_RUN_ID");
  const doctorId = env("E2E_DOCTOR_ID");
  const doctorName = env("E2E_DOCTOR_NAME");
  const email = `patient-${runId}-${Date.now()}@e2e.test`;
  const password = `Patient-${runId}-Pass9!`;
  const phone = `+2162${String(Date.now()).slice(-7)}`;

  const patientContext = await englishContext(browser);
  const patient = await patientContext.newPage();
  const staffContext = await englishContext(browser);
  const staff = await staffContext.newPage();

  let firstToken;

  await test.step("patient registers", async () => {
    await patient.goto("/register");
    await patient.getByLabel("Full name").fill(`E2E Patient ${runId}`);
    await patient.getByLabel("Phone number").fill(phone);
    await patient.getByLabel("Email address").fill(email);
    await patient.getByLabel("Password", { exact: true }).fill(password);
    await patient.getByRole("checkbox").check();
    await patient.getByRole("button", { name: "Sign up" }).click();
    await expect(patient).toHaveURL(/\/$/);
  });

  await test.step("patient verifies the email from the link", async () => {
    const link = await waitForVerificationLink(email);
    await patient.goto(link);
    await expect(patient.getByText("Your email address is confirmed.", { exact: false })).toBeVisible();
  });

  await test.step("patient books today's first slot", async () => {
    await patient.goto(`/doctors/${doctorId}`);
    await pickFirstSlot(patient);
    await patient.getByRole("button", { name: "Book", exact: true }).click();
    const confirmation = patient.getByRole("status").filter({ hasText: "Operation successful" });
    await expect(confirmation.getByTestId("appointment-ticket")).toBeVisible();
    [firstToken] = await ticketTokens(confirmation);
    expect(firstToken).toBeTruthy();
  });

  await test.step("staff logs in with a username", async () => {
    await staff.goto("/login");
    await staff.getByLabel("Email or username").fill(env("E2E_STAFF_USERNAME"));
    await staff.getByLabel("Password", { exact: true }).fill(env("E2E_STAFF_PASSWORD"));
    await staff.getByRole("button", { name: "Log in" }).click();
    await expect(staff).not.toHaveURL(/\/login/);
  });

  await test.step("staff scans the ticket and checks the patient in", async () => {
    await staff.goto("/staff/scanner");
    // A hardware scanner types the code into this field and presses Enter.
    await staff.getByLabel("Barcode").fill(firstToken);
    await staff.getByLabel("Barcode").press("Enter");
    await expect(staff.getByText("Booked", { exact: true })).toBeVisible();
    await staff.getByRole("button", { name: "Mark present" }).click();
    await expect(staff.getByText("Checked in", { exact: true })).toBeVisible();
  });

  await test.step("staff completes the visit with a follow-up", async () => {
    await staff.getByRole("button", { name: "Complete visit" }).click();
    const dialog = staff.getByRole("dialog");
    await dialog.getByLabel("Book a follow-up").check();
    await dialog.getByRole("combobox").selectOption({ label: doctorName });
    await pickFirstSlot(dialog);
    await dialog.getByRole("button", { name: "Complete", exact: true }).click();
    await expect(dialog.getByText("Visit completed, follow-up booked")).toBeVisible();
    await expect(dialog.getByText(doctorName)).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();
  });

  await test.step("patient sees the follow-up ticket", async () => {
    await patient.goto("/appointments");
    await expect(patient.getByText("Completed", { exact: true })).toBeVisible();
    await expect
      .poll(async () => (await ticketTokens(patient)).filter((token) => token !== firstToken).length)
      .toBe(1);
  });

  await patientContext.close();
  await staffContext.close();
});
