const mongoose = require("mongoose");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const TicketPrintAudit = require("../models/TicketPrintAudit");
const {
  printAppointment,
} = require("../services/printService");

describe("TASK-30 ticket printing", () => {
  it("returns a printable payload and records print/reprint audits without secrets", async () => {
    const specialty = await Specialty.create({
      key: "general",
      name: { fr: "Général", en: "General", ar: "عام" },
    });
    const doctor = await Doctor.create({
      fullName: "Print doctor",
      specialtyId: specialty._id,
      specialty: specialty.name.en,
      email: `print-${new mongoose.Types.ObjectId()}@example.com`,
      phone: `+216${String(Date.now()).slice(-8)}`,
    });
    const user = await User.create({
      name: "Print patient",
      email: `print-patient-${new mongoose.Types.ObjectId()}@example.com`,
      phone: "+21622123456",
      password: "hashed",
    });
    const profile = await PatientProfile.create({
      firstName: "Print",
      lastName: "patient",
      userId: user._id,
      phone: user.phone,
      email: user.email,
    });
    const appointment = await Appointment.create({
      barcode: "PrintToken123456",
      barcodeToken: "PrintToken123456",
      barcodeImages: {
        code128: "data:image/png;base64,Y29kZTE=",
        qr: "data:image/png;base64,cXI=",
      },
      doctor: doctor._id,
      doctorId: doctor._id,
      patient: user._id,
      patientProfileId: profile._id,
      appointmentDate: new Date("2099-01-02T08:00:00.000Z"),
      appointmentDateUtc: new Date("2099-01-02T08:00:00.000Z"),
      clinicLocalDateKey: "2099-01-02",
      specialtyId: specialty._id,
      status: "booked",
      occupiesSlot: true,
    });

    const actor = {
      _id: new mongoose.Types.ObjectId(),
      roles: ["staff"],
      specialtyIds: [specialty._id],
    };
    const first = await printAppointment(appointment._id, {
      actor,
      actorUserId: actor._id,
      reason: "Initial print",
    });
    const second = await printAppointment(appointment._id, {
      actor,
      actorUserId: actor._id,
      reason: "Patient requested another copy",
    });

    expect(first.action).toBe("print");
    expect(second.action).toBe("reprint");
    expect(first.barcodeToken).toBe("PrintToken123456");
    expect(first.barcodeImages.qr).toContain("data:image/png");
    expect(first.password).toBeUndefined();
    await expect(TicketPrintAudit.countDocuments({
      appointmentId: appointment._id,
    })).resolves.toBe(2);
  });
});
