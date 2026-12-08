const mongoose = require("mongoose");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const Appointment = require("../models/Appointment");
const PatientProfile = require("../models/PatientProfile");
const { getMyAppointments } = require("../controller/appointmentController");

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

describe("L05 patient ticket images", () => {
  // T14: images are no longer stored; the list carries the token and the
  // client loads GET /appointment/:id/ticket-image (covered in t14.test.js).
  it("returns the ticket token and doctor with the patient's appointments, without images", async () => {
    const patientId = new mongoose.Types.ObjectId();
    const profile = await PatientProfile.create({ firstName: "Amal", userId: patientId });
    const specialty = await Specialty.create({
      key: "pediatrics",
      name: { fr: "Pédiatrie", en: "Pediatrics", ar: "طب الأطفال" },
    });
    const doctor = await Doctor.create({
      specialtyId: specialty._id,
      fullName: "Dr Amal",
      specialty: "Children",
      email: `doctor-${new mongoose.Types.ObjectId()}@example.com`,
      phone: "+21655000111",
    });
    await Appointment.create({
      barcodeToken: "L05-TOKEN",
      doctorId: doctor._id,
      specialtyId: specialty._id,
      patientProfileId: profile._id,
      appointmentDateUtc: new Date("2099-01-02T08:00:00.000Z"),
    });

    const res = fakeRes();
    await getMyAppointments({ userId: patientId }, res);

    expect(res.statusCode).toBe(200);
    const [row] = res.body.data.upcoming;
    expect(row.barcodeToken).toBe("L05-TOKEN");
    expect(row.doctor.fullName).toBe("Dr Amal");
    expect(row.appointmentDate).toEqual(new Date("2099-01-02T08:00:00.000Z"));
    expect(row).not.toHaveProperty("barcodeImages");
  });
});
