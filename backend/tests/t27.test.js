const ClinicConfig = require("../models/ClinicConfig");
const { getClinicBranding, getPublicClinic } = require("../services/clinicConfigService");
const {
  renderAppointmentConfirmation,
  renderDoctorSuspension,
} = require("../services/notifications/emailTemplates");
const {
  createNotificationService,
  formatSender,
} = require("../services/notifications/notificationService");

const LOGO = "https://res.cloudinary.com/demo/image/upload/clinic-logo.png";

const seedClinic = (overrides = {}) =>
  ClinicConfig.create({
    singletonKey: "default",
    name: { fr: "Clinique Lumière", en: "Light Clinic", ar: "عيادة النور" },
    logo: { url: LOGO, publicId: "clinic-logo" },
    defaultLanguage: "fr",
    emailSenderName: "Clinique Lumiere",
    ...overrides,
  });

const fakeDeliveryModel = () => ({
  create: async (doc) => ({ _id: "d1", ...doc }),
  updateOne: async () => ({}),
});

describe("T27 clinic branding in emails", () => {
  const previousFrom = process.env.EMAIL_FROM;
  beforeEach(() => {
    process.env.EMAIL_FROM = "no-reply@clinic.example";
  });
  afterEach(() => {
    if (previousFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = previousFrom;
  });

  it("returns the localized name, logo and sender name, falling back to the default language", async () => {
    await seedClinic({ name: { fr: "Clinique Lumière", en: "", ar: "عيادة النور" } });
    expect(await getClinicBranding("ar")).toEqual({
      name: "عيادة النور",
      logoUrl: LOGO,
      senderName: "Clinique Lumiere",
    });
    expect((await getClinicBranding("en")).name).toBe("Clinique Lumière");
  });

  it("does not expose the sender name publicly", async () => {
    await seedClinic();
    expect(await getPublicClinic()).not.toHaveProperty("emailSenderName");
  });

  it("renders the clinic name and logo in both templates and escapes the name", () => {
    const branding = { name: "A <b>&</b> Clinic", logoUrl: LOGO };
    const confirmation = renderAppointmentConfirmation({
      locale: "en",
      barcodeText: "TICKET-1",
      appointmentDate: "2030-01-02T07:00:00.000Z",
      timeZone: "Africa/Tunis",
      branding,
    });
    expect(confirmation.html).toContain(`<img src="${LOGO}"`);
    expect(confirmation.html).toContain("A &lt;b&gt;&amp;&lt;/b&gt; Clinic");
    expect(confirmation.html).not.toContain("<b>");
    expect(confirmation.text.startsWith("A <b>&</b> Clinic\n")).toBe(true);

    const suspension = renderDoctorSuspension({
      locale: "ar",
      doctorName: "Dr X",
      appointmentDate: "2030-01-02T07:00:00.000Z",
      timeZone: "Africa/Tunis",
      branding: { name: "عيادة النور", logoUrl: LOGO },
    });
    expect(suspension.html).toContain("عيادة النور");
    expect(suspension.html).toContain(LOGO);
  });

  it("drops a non-https logo and renders no header without branding", () => {
    const message = renderAppointmentConfirmation({
      locale: "fr",
      barcodeText: "T",
      appointmentDate: "2030-01-02T07:00:00.000Z",
      timeZone: "Africa/Tunis",
      branding: { name: "", logoUrl: "javascript:alert(1)" },
    });
    expect(message.html).not.toContain("<header>");
    expect(message.html).not.toContain("javascript:");
  });

  it("formats the sender with the clinic name and keeps the configured address", () => {
    expect(formatSender("Clinique Lumiere", "no-reply@clinic.example")).toBe(
      '"Clinique Lumiere" <no-reply@clinic.example>'
    );
    expect(formatSender("Clinique", "Old Name <no-reply@clinic.example>")).toBe(
      '"Clinique" <no-reply@clinic.example>'
    );
    expect(formatSender("", "no-reply@clinic.example")).toBe("no-reply@clinic.example");
    expect(formatSender('Bad"\r\nBcc: x@y', "a@b.example")).toBe('"BadBcc: xy" <a@b.example>');
  });

  it("sends the confirmation with the clinic sender name, name and logo", async () => {
    await seedClinic();
    const sent = [];
    const service = createNotificationService({
      DeliveryModel: fakeDeliveryModel(),
      emailAdapter: {
        async send(message) {
          sent.push(message);
          return { providerMessageId: "m1" };
        },
      },
    });
    const result = await service.sendAppointmentConfirmation({
      to: "patient@example.com",
      barcodeText: "TICKET-123",
      appointmentDate: "2030-01-02T07:00:00.000Z",
      locale: "en",
    });
    expect(result.status).toBe("sent");
    expect(sent[0].from).toBe('"Clinique Lumiere" <no-reply@clinic.example>');
    expect(sent[0].html).toContain("Light Clinic");
    expect(sent[0].html).toContain(LOGO);
  });
});
