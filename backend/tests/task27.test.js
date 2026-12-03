const mongoose = require("mongoose");
const User = require("../models/User");
const Appointment = require("../models/Appointment");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const { transitionAppointmentStatus } = require("../services/appointmentService");
const { markEligibleNoShow } = require("../config/cronJobs");

describe("TASK-27 cancellation and timezone no-show", () => {
  const createAppointment = async (appointmentDate) => {
    const user = await User.create({
      name: "Appointment owner",
      email: `cancel-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
    });
    return Appointment.create({
      barcode: `HOSP-${new mongoose.Types.ObjectId()}`,
      doctor: new mongoose.Types.ObjectId(),
      patient: user._id,
      appointmentDate,
    });
  };

  it("cancels without deleting and keeps an audit", async () => {
    const appointment = await createAppointment(
      new Date("2099-01-02T08:00:00.000Z")
    );
    const actor = new mongoose.Types.ObjectId();
    const cancelled = await transitionAppointmentStatus({
      appointmentId: appointment._id,
      toStatus: "cancelled",
      actorUserId: actor,
      reason: "Patient request",
      source: "api",
    });

    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.occupiesSlot).toBe(false);
    await expect(Appointment.exists({ _id: appointment._id })).resolves.toBeTruthy();
    await expect(AppointmentStatusAudit.findOne({
      appointmentId: appointment._id,
      toStatus: "cancelled",
    })).resolves.toMatchObject({ actorUserId: actor, reason: "Patient request" });
  });

  it("marks past booked appointments no-show once and leaves future appointments booked", async () => {
    const past = await createAppointment(new Date("2020-01-02T08:00:00.000Z"));
    const future = await createAppointment(new Date("2099-01-02T08:00:00.000Z"));
    const now = new Date("2026-01-01T12:00:00.000Z");

    await expect(markEligibleNoShow({ now })).resolves.toMatchObject({ updated: 1 });
    await expect(markEligibleNoShow({ now })).resolves.toMatchObject({ updated: 0 });
    await expect(Appointment.findById(past._id)).resolves.toMatchObject({
      status: "no_show",
      occupiesSlot: false,
    });
    await expect(Appointment.findById(future._id)).resolves.toMatchObject({
      status: "booked",
      occupiesSlot: true,
    });
  });
});
