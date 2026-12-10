const {
  createEmailAdapter,
} = require("../services/notifications/emailAdapter");
const {
  renderAppointmentConfirmation,
} = require("../services/notifications/emailTemplates");
const {
  createNotificationService,
} = require("../services/notifications/notificationService");

describe("TASK-07 email notification adapter", () => {
  it("renders localized confirmation content with a valid direction", () => {
    const message = renderAppointmentConfirmation({
      locale: "ar",
      barcodeText: "TICKET-123",
      appointmentDate: "2030-01-02T07:00:00.000Z",
    });

    expect(message.subject).toBe("تأكيد الموعد");
    expect(message.html).toContain('<html lang="ar" dir="rtl">');
    expect(message.html).toContain("TICKET-123");
    expect(message.text).toContain("تاريخ الموعد");
  });

  it("uses the provider adapter contract without reading provider secrets in tests", async () => {
    const sent = [];
    const adapter = createEmailAdapter({
      createTransporter: () => ({
        sendMail: async (message) => {
          sent.push(message);
          return { messageId: "provider-message-1" };
        },
      }),
    });

    const result = await adapter.send({
      from: "no-reply@example.com",
      to: "patient@example.com",
      subject: "Test",
      text: "Test",
      html: "<p>Test</p>",
    });

    expect(result).toEqual({ providerMessageId: "provider-message-1" });
    expect(sent[0].to).toBe("patient@example.com");
  });

  it("records delivery failure without throwing or blocking the caller", async () => {
    const records = [];
    const DeliveryModel = {
      async create(payload) {
        const record = { _id: "delivery-1", ...payload };
        records.push(record);
        return record;
      },
      async updateOne(filter, update) {
        Object.assign(
          records.find((record) => record._id === filter._id),
          update.$set
        );
      },
    };
    const service = createNotificationService({
      DeliveryModel,
      emailAdapter: {
        async send() {
          throw new Error("provider unavailable");
        },
      },
    });

    await expect(
      service.sendAppointmentConfirmation({
        to: "patient@example.com",
        barcodeText: "TICKET-123",
        appointmentDate: "2030-01-02T07:00:00.000Z",
      })
    ).resolves.toMatchObject({
      status: "failed",
      errorCode: "EMAIL_DELIVERY_FAILED",
    });
    expect(records[0].status).toBe("failed");
    // T40: a failed confirmation is scheduled for an automatic retry.
    expect(records[0].nextAttemptAt).toBeInstanceOf(Date);
    expect(records[0].lastErrorCode).toBe("EMAIL_DELIVERY_FAILED");
  });
});
