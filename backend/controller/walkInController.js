const PatientProfile = require("../models/PatientProfile");
const { bookAppointment, BookingError } = require("../services/bookingService");
const { toProfileSummary } = require("../services/patientProfileService");
const { fail } = require("../utils/apiError");
const httpStatusText = require("../utils/httpStatusText");

const isPresent = (value) => typeof value === "string" && value.trim() !== "";

/**
 * @desc Book a walk-in: either for an existing profile ({patientProfileId})
 * or for a new one ({firstName, lastName?, phone?, email?}), never both.
 * @rout POST /appointment/walk-ins
 * @access private (admin, staff)
 */
const createWalkIn = async (req, res, next) => {
  const {
    patientProfileId,
    firstName,
    lastName,
    phone,
    email,
    doctorId,
    appointmentDate,
  } = req.body || {};

  const hasProfileId = isPresent(patientProfileId);
  const hasNewPatient = isPresent(firstName);
  if (hasProfileId === hasNewPatient) {
    return fail(
      res,
      400,
      "Give either an existing patient profile or new patient fields",
      "VALIDATION_ERROR"
    );
  }

  try {
    const appointment = await bookAppointment({
      actor: { userId: req.userId, roles: req.roles || [], user: req.user },
      doctorId,
      appointmentDate,
      patientProfileId: hasProfileId ? patientProfileId : undefined,
      newPatient: hasNewPatient
        ? {
            firstName,
            lastName,
            phone: isPresent(phone) ? phone : null,
            email: isPresent(email) ? email : null,
          }
        : null,
      source: "walk_in",
      barcodeData: req.barcodeData,
      locale: req.language || "fr",
    });
    const profile = await PatientProfile.findById(appointment.patientProfileId).lean();
    return res.status(201).json({
      status: httpStatusText.SUCCESS,
      data: {
        appointment,
        patientProfile: profile ? toProfileSummary(profile) : null,
      },
    });
  } catch (error) {
    if (error instanceof BookingError) {
      return fail(res, error.status, error.message, error.code);
    }
    return next(error);
  }
};

module.exports = { createWalkIn };
