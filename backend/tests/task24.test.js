const mongoose = require("mongoose");
const User = require("../models/User");
const Appointment = require("../models/Appointment");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const {
  transitionAppointmentStatus,
} = require("../services/appointmentService");
const {
  buildAppointmentStatusMigrationPlan,
} = require("../scripts/migrateAppointmentStatus");

describe("TASK-24 appointment statuses and audits", () => {
  it("defaults new appointments to booked and occupies the slot", async () => {
    const user = await User.create({
      name: "Appointment owner",
      email: `appointment-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
    });
    const appointment = await Appointment.create({
      barcodeToken: `HOSP-${new mongoose.Types.ObjectId()}`,
      doctorId: new mongoose.Types.ObjectId(),
      patientProfileId: new mongoose.Types.ObjectId(),
      appointmentDateUtc: new Date("2099-01-02T08:00:00.000Z"),
    });

    expect(appointment.status).toBe("booked");
    expect(appointment.occupiesSlot).toBe(true);
    expect(appointment.clinicLocalDateKey).toBe("2099-01-02");
  });

  it("enforces transitions, timestamps, occupancy, and actor audit", async () => {
    const user = await User.create({
      name: "Audit owner",
      email: `audit-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
    });
    const actorId = new mongoose.Types.ObjectId();
    const appointment = await Appointment.create({
      barcodeToken: `HOSP-${new mongoose.Types.ObjectId()}`,
      doctorId: new mongoose.Types.ObjectId(),
      patientProfileId: new mongoose.Types.ObjectId(),
      appointmentDateUtc: new Date("2099-01-02T08:00:00.000Z"),
    });

    const checkedIn = await transitionAppointmentStatus({
      appointmentId: appointment._id,
      toStatus: "checked_in",
      actorUserId: actorId,
      reason: "Reception check-in",
      source: "api",
    });
    expect(checkedIn.status).toBe("checked_in");
    expect(checkedIn.occupiesSlot).toBe(true);
    expect(checkedIn.checkedInAt).toBeInstanceOf(Date);
    await expect(AppointmentStatusAudit.findOne({
      appointmentId: appointment._id,
      toStatus: "checked_in",
    })).resolves.toMatchObject({
      actorUserId: actorId,
      reason: "Reception check-in",
      source: "api",
    });

    const completed = await transitionAppointmentStatus({
      appointmentId: appointment._id,
      toStatus: "completed",
      actorUserId: actorId,
      source: "api",
    });
    expect(completed.occupiesSlot).toBe(false);
    await expect(
      transitionAppointmentStatus({
        appointmentId: appointment._id,
        toStatus: "checked_in",
        actorUserId: actorId,
        source: "api",
      })
    ).rejects.toMatchObject({ code: "INVALID_STATUS_TRANSITION" });
  });

  it("reports future and past legacy status decisions without writing", () => {
    const plan = buildAppointmentStatusMigrationPlan([
      { _id: "future", appointmentDate: new Date("2099-01-02T08:00:00.000Z") },
      { _id: "past", appointmentDate: new Date("2000-01-02T08:00:00.000Z") },
    ], new Date("2026-01-01T00:00:00.000Z"));

    expect(plan).toEqual([
      expect.objectContaining({ appointmentId: "future", proposedStatus: "booked" }),
      expect.objectContaining({ appointmentId: "past", proposedStatus: "review_required" }),
    ]);
  });
});
