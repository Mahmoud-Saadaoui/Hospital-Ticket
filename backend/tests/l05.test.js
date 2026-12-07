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
  it("returns the QR and Code 128 images with the patient's appointments", async () => {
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
      barcode: "HOSP-L05-TOKEN",
      barcodeImage: "data:image/png;base64,CODE128",
      barcodeImages: {
        code128: "data:image/png;base64,CODE128",
        qr: "data:image/png;base64,QR",
      },
      doctor: doctor._id,
      patientProfileId: profile._id,
      appointmentDate: new Date("2099-01-02T08:00:00.000Z"),
    });

    const res = fakeRes();
    await getMyAppointments({ userId: patientId }, res);

    expect(res.statusCode).toBe(200);
    const [row] = res.body.data.upcoming;
    expect(row.barcode).toBe("HOSP-L05-TOKEN");
    expect(row.barcodeImages).toMatchObject({
      code128: "data:image/png;base64,CODE128",
      qr: "data:image/png;base64,QR",
    });
  });
});
