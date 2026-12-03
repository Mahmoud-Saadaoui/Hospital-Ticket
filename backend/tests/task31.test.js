const {
  createNotificationService,
} = require("../services/notifications/notificationService");
const { renderAppointmentConfirmation } = require("../services/notifications/emailTemplates");

describe("TASK-31 ticket email delivery", () => {
  it("renders localized email content with QR and Code 128", () => {
    const message = renderAppointmentConfirmation({
      locale: "ar",
      barcodeText: "SecureToken123456",
      barcodeImages: {
        qr: "data:image/png;base64,qr",
        code128: "data:image/png;base64,code128",
      },
      appointmentDate: "2030-01-02T07:00:00.000Z",
    });
    expect(message.html).toContain("data:image/png;base64,qr");
    expect(message.html).toContain("data:image/png;base64,code128");
    expect(message.html).toContain('<html lang="ar" dir="rtl">');
    expect(message.text).toContain("SecureToken123456");
  });

  it("records delivery failure without blocking booking", async () => {
    const records = [];
    const service = createNotificationService({
      DeliveryModel: {
        async create(payload) {
          const record = { _id: "delivery-31", ...payload };
          records.push(record);
          return record;
        },
        async updateOne(filter, update) {
          Object.assign(records.find(({ _id }) => _id === filter._id), update.$set);
        },
      },
      emailAdapter: {
        async send() {
          throw new Error("provider unavailable");
        },
      },
    });
    await expect(service.sendAppointmentConfirmation({
      to: "patient@example.com",
      recipientUserId: "user-31",
      appointmentId: "appointment-31",
      barcodeText: "SecureToken123456",
      barcodeImages: {
        qr: "data:image/png;base64,qr",
        code128: "data:image/png;base64,code128",
      },
      appointmentDate: "2030-01-02T07:00:00.000Z",
    })).resolves.toMatchObject({ status: "failed" });
    expect(records[0].status).toBe("failed");
  });
});
