const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const User = require("../models/User");
const AppointmentStatusAudit = require("../models/AppointmentStatusAudit");
const { resolveUserScope } = require("./scopeService");
const { generateBarcodeImages, generateBarcodeToken } = require("./barcodeService");
const { getClinicDateKey, isValidClinicSlot } = require("../utils/timezone");
const { sendAppointmentConfirmation } = require("./notifications/notificationService");

const errorWithCode = (code, message) => Object.assign(new Error(message), { code });

const completeAppointment = async (
  appointmentId,
  { actorUserId, actor, followUp, notificationService = { sendAppointmentConfirmation }, now = new Date() }
) => {
  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    const appointment = await Appointment.findById(appointmentId).session(session);
    if (!appointment) throw errorWithCode("APPOINTMENT_NOT_FOUND", "Appointment not found");
    if (appointment.status !== "checked_in") {
      throw errorWithCode("COMPLETION_NOT_ALLOWED", "Appointment cannot be completed");
    }

    let followUpAppointment = null;
    if (followUp) {
      if (!mongoose.Types.ObjectId.isValid(followUp.doctorId) || !followUp.date) {
        throw errorWithCode("FOLLOW_UP_REQUIRED_DATA", "Follow-up data is incomplete");
      }
      const followUpDate = new Date(followUp.date);
      if (Number.isNaN(followUpDate.getTime()) || !isValidClinicSlot(followUpDate)) {
        throw errorWithCode("FOLLOW_UP_REQUIRED_DATA", "Follow-up slot is invalid");
      }
      const followDoctor = await Doctor.findById(followUp.doctorId).session(session);
      if (!followDoctor || followDoctor.status === "suspended") {
        throw errorWithCode("DOCTOR_OUT_OF_SCOPE", "Follow-up doctor is unavailable");
      }
      if (!actor?.roles?.includes("admin")) {
        const scope = await resolveUserScope(actor);
        if (!scope.canAccessSpecialty(followDoctor.specialtyId)) {
          throw errorWithCode("DOCTOR_OUT_OF_SCOPE", "Follow-up doctor is outside your scope");
        }
      }
      const token = generateBarcodeToken();
      const images = await generateBarcodeImages(token);
      [followUpAppointment] = await Appointment.create([{
        barcode: token,
        barcodeToken: token,
        barcodeImage: images.code128,
        barcodeImages: images,
        doctor: followDoctor._id,
        doctorId: followDoctor._id,
        patient: appointment.patient,
        patientProfileId: appointment.patientProfileId,
        appointmentDate: followUpDate,
        appointmentDateUtc: followUpDate,
        clinicLocalDateKey: getClinicDateKey(followUpDate),
        specialtyId: followDoctor.specialtyId,
        bookedByUserId: actorUserId,
        status: "booked",
        occupiesSlot: true,
        confirmationState: "normal",
        source: "follow_up",
        followUpOf: appointment._id,
      }], { session });
    }

    appointment.status = "completed";
    appointment.occupiesSlot = false;
    appointment.completedAt = now;
    appointment.completedBy = actorUserId;
    await appointment.save({ session });
    await AppointmentStatusAudit.create([{
      appointmentId: appointment._id,
      fromStatus: "checked_in",
      toStatus: "completed",
      actorUserId,
      source: "api",
      createdAt: now,
      updatedAt: now,
    }], { session });
    await session.commitTransaction();

    if (followUpAppointment) {
      const patient = appointment.patient
        ? await User.findById(appointment.patient).select("email")
        : null;
      if (patient?.email) {
        await notificationService.sendAppointmentConfirmation({
          to: patient.email,
          recipientUserId: patient._id,
          appointmentId: followUpAppointment._id,
          barcodeText: followUpAppointment.barcodeToken,
          barcodeImage: followUpAppointment.barcodeImage,
          barcodeImages: followUpAppointment.barcodeImages,
          appointmentDate: followUpAppointment.appointmentDateUtc,
        });
      }
    }
    return { appointment, followUp: followUpAppointment };
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    if (error.code === 11000) {
      error.code = "FOLLOW_UP_SLOT_BOOKED";
    }
    throw error;
  } finally {
    await session.endSession();
  }
};

module.exports = { completeAppointment };
