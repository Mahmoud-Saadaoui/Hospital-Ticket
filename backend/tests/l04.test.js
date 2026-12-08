const mongoose = require("mongoose");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const Appointment = require("../models/Appointment");
const PatientProfile = require("../models/PatientProfile");
const User = require("../models/User");
const { getAdminAppointments } = require("../controller/workspaceController");

const adminReq = async () => ({
  user: await User.create({
    name: "admin",
    email: `admin-${new mongoose.Types.ObjectId()}@example.com`,
    password: "x",
    roles: ["admin"],
  }),
  query: {},
});

const fakeRes = () => {
  const res = {};
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};

describe("L04 admin appointment list", () => {
  it("returns 200 with an empty list when there are no appointments", async () => {
    const res = fakeRes();
    await getAdminAppointments(await adminReq(), res, (error) => { throw error; });
    expect(res.statusCode).toBe(200);
    expect(res.body.data.appointments).toEqual([]);
  });

  it("returns patient name, doctor, localized specialty and status without contact data", async () => {
    const specialty = await Specialty.create({
      key: "pediatrics",
      name: { fr: "Pédiatrie", en: "Pediatrics", ar: "طب الأطفال" },
    });
    const doctor = await Doctor.create({
      fullName: "Dr Amal",
      specialtyId: specialty._id,
      specialty: "Children",
      email: `doctor-${new mongoose.Types.ObjectId()}@example.com`,
      phone: "+21655000111",
    });
    const profile = await PatientProfile.create({
      firstName: "Karim",
      lastName: "Ben Ali",
      phone: "+21622123456",
      email: "karim@example.com",
    });
    await Appointment.create({
      barcodeToken: `HOSP-${new mongoose.Types.ObjectId()}`,
      doctorId: doctor._id,
      specialtyId: specialty._id,
      patientProfileId: profile._id,
      appointmentDateUtc: new Date("2099-01-02T08:00:00.000Z"),
      status: "checked_in",
    });

    const res = fakeRes();
    await getAdminAppointments(await adminReq(), res, (error) => { throw error; });
    expect(res.statusCode).toBe(200);
    const [row] = res.body.data.appointments;
    expect(row.patient.name).toBe("Karim Ben Ali");
    expect(row.doctor.fullName).toBe("Dr Amal");
    expect(row.status).toBe("checked_in");
    expect(row.specialty.name).toMatchObject({ en: "Pediatrics", ar: "طب الأطفال" });
    const serialized = JSON.stringify(row);
    expect(serialized).not.toContain("karim@example.com");
    expect(serialized).not.toContain("+21622123456");
    expect(serialized).not.toContain("+21655000111");
  });
});
