const mongoose = require("mongoose");
const PatientProfile = require("../models/PatientProfile");
const Appointment = require("../models/Appointment");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const ClinicConfig = require("../models/ClinicConfig");
const { markEligibleNoShow } = require("../jobs/noShowJob");
const { startJobs, NO_SHOW_SCHEDULE } = require("../jobs");
const { DEFAULT_TIMEZONE } = require("../config/clinic");

const createAppointment = async (appointmentDateUtc, status = "booked") => {
  const profile = await PatientProfile.create({ firstName: "No-show", lastName: "Owner" });
  return Appointment.create({
    barcodeToken: `T04-${new mongoose.Types.ObjectId()}`,
    doctorId: new mongoose.Types.ObjectId(),
    patientProfileId: profile._id,
    appointmentDateUtc,
    status,
  });
};

// 09:00 and 10:00 clinic time (Africa/Tunis, UTC+1): valid half-hour slots.
const nine = new Date("2026-06-01T08:00:00.000Z");
const ten = new Date("2026-06-01T09:00:00.000Z");
const after = (start, m) => new Date(start.getTime() + m * 60 * 1000);

describe("T04 no-show job", () => {
  it("defaults the grace period to 60 minutes", async () => {
    const config = await ClinicConfig.create({});
    expect(config.noShowGraceMinutes).toBe(60);
  });

  it("marks only booked appointments past start + grace, once, with a cron audit", async () => {
    const overdue = await createAppointment(nine);
    const withinGrace = await createAppointment(ten);
    const checkedIn = await createAppointment(nine, "checked_in");
    // 61 min after 09:00, 1 min after 10:00.
    const now = after(nine, 61);

    await expect(markEligibleNoShow({ now })).resolves.toEqual({ updated: 1 });
    await expect(markEligibleNoShow({ now })).resolves.toEqual({ updated: 0 });

    expect((await Appointment.findById(overdue._id)).status).toBe("no_show");
    expect((await Appointment.findById(withinGrace._id)).status).toBe("booked");
    expect((await Appointment.findById(checkedIn._id)).status).toBe("checked_in");
    const audits = await AppointmentStatusAudit.find({ appointmentId: overdue._id });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ fromStatus: "booked", toStatus: "no_show", source: "cron" });
  });

  it("uses the configured grace period", async () => {
    await ClinicConfig.create({ noShowGraceMinutes: 10 });
    const appointment = await createAppointment(nine);
    const now = after(nine, 15);

    await expect(markEligibleNoShow({ now })).resolves.toEqual({ updated: 1 });
    expect((await Appointment.findById(appointment._id)).status).toBe("no_show");
  });
});

describe("T04 job scheduling", () => {
  const fakeCron = () => ({ schedule: vi.fn(() => ({ stop: vi.fn() })) });

  it("starts nothing unless RUN_JOBS=true", () => {
    for (const env of [{}, { RUN_JOBS: "false" }, { RUN_JOBS: "1" }]) {
      const cron = fakeCron();
      expect(startJobs({ env, cron })).toEqual([]);
      expect(cron.schedule).not.toHaveBeenCalled();
    }
  });

  it("schedules the no-show job every 15 minutes in the clinic timezone", () => {
    const cron = fakeCron();
    expect(startJobs({ env: { RUN_JOBS: "true" }, cron, timezone: DEFAULT_TIMEZONE })).toHaveLength(2);
    expect(NO_SHOW_SCHEDULE).toBe("*/15 * * * *");
    expect(cron.schedule).toHaveBeenCalledWith(
      NO_SHOW_SCHEDULE,
      expect.any(Function),
      { timezone: DEFAULT_TIMEZONE }
    );
  });
});
