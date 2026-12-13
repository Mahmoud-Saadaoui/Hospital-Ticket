const Doctor = require("../models/Doctor");
const path = require("path");
const {
  cloudinaryUploadImg,
  cloudinaryDeleteImg,
} = require("../utils/cloudinary");
const fs = require("fs");
const httpStatusText = require("../utils/httpStatusText");
const mongoose = require("mongoose");
const { resolveActiveSpecialty } = require("../services/specialtyService");
const { normalizePhone } = require("../utils/normalizePhone");
const {
  PhoneInUseError,
  assertPhoneFreeForDoctor,
} = require("../services/phoneOwnershipService");
const {
  ContactConflictError,
  syncOwnerContacts,
} = require("../services/contactRegistryService");
const doctorService = require("../services/doctorService");
const { recordAdminAction } = require("../services/auditService");
const { getDoctorPatients: deriveDoctorPatients } = require("../services/doctorPatientService");
const { logger } = require("../utils/logger");

// Pays utilisé quand le numéro est saisi sans préfixe international (+216...)
const DEFAULT_PHONE_COUNTRY = "TN";

const getPagination = (req) => {
  const requestedPage = Number.parseInt(req.query.page, 10);
  const requestedLimit = Number.parseInt(req.query.limit, 10);
  const page = Number.isInteger(requestedPage) && requestedPage > 0
    ? requestedPage
    : 1;
  const limit = Number.isInteger(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, 50)
    : 10;

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
};

const buildPagination = (page, limit, total) => ({
  page,
  limit,
  total,
  pages: Math.ceil(total / limit),
  hasNextPage: page * limit < total,
  hasPreviousPage: page > 1,
});

const { fail } = require("../utils/apiError");
const doctorScheduleService = require("../services/doctorScheduleService");
const availabilityService = require("../services/availabilityService");
const { ClinicConfigError } = require("../services/clinicConfigService");

const isBlank = (value) =>
  value === undefined || value === null || (typeof value === "string" && !value.trim());

// Optional contacts: blank means "none". Returns { value } or { error }.
const readOptionalEmail = (raw) => {
  if (isBlank(raw)) return { value: null };
  if (typeof raw !== "string") return { error: "VALIDATION_ERROR" };
  return { value: raw.trim().toLowerCase() };
};

const readOptionalPhone = (raw, country) => {
  if (isBlank(raw)) return { value: null };
  const phone = normalizePhone(raw, country || DEFAULT_PHONE_COUNTRY);
  return phone ? { value: phone } : { error: "INVALID_PHONE" };
};

const sendDoctorConflict = (res, field) =>
  field === "email"
    ? fail(res, 409, "Doctor email already exists", "DOCTOR_EMAIL_EXISTS")
    : fail(res, 409, "Doctor phone already exists", "DOCTOR_PHONE_EXISTS");

const sendPhoneInUse = (res) =>
  fail(res, 409, "Phone number already used by someone else", "PHONE_IN_USE");

const sendContactConflict = (res) =>
  fail(res, 409, "Contact already exists", "CONTACT_ALREADY_EXISTS");

// Gère les erreurs MongoDB/Mongoose communes à la création et à la modification.
// Retourne true si l'erreur a été traitée.
const handleDoctorWriteError = (error, res) => {
  // Collision d'index unique (notamment en cas de requêtes concurrentes)
  if (error.code === 11000) {
    const field = Object.keys(error.keyPattern || error.keyValue || {})[0];
    if (field === "email" || field === "phone") {
      sendDoctorConflict(res, field);
      return true;
    }
  }

  if (error.name === "ValidationError") {
    const firstMessage =
      Object.values(error.errors || {})[0]?.message || "Validation error";
    fail(res, 400, firstMessage, "VALIDATION_ERROR");
    return true;
  }

  if (error.code === "SPECIALTY_NOT_FOUND") {
    fail(res, 404, error.message, error.code);
    return true;
  }

  if (error.code === "SPECIALTY_INACTIVE") {
    fail(res, 400, error.message, error.code);
    return true;
  }

  if (
    [
      "DOCTOR_NOT_FOUND",
      "DOCTOR_ALREADY_SUSPENDED",
      "DOCTOR_HAS_HISTORY",
      "DOCTOR_HAS_BOOKING_EXCEPTION",
    ].includes(error.code)
  ) {
    fail(res, error.code === "DOCTOR_NOT_FOUND" ? 404 : 409, error.message, error.code);
    return true;
  }

  // Identifiant invalide (ex: /doctors/abc)
  if (error.name === "CastError" && error.path === "_id") {
    fail(res, 404, "doctor not found", "DOCTOR_NOT_FOUND");
    return true;
  }

  return false;
};

/**
 *
 * @desc Create New Doctor
 * @rout /doctor/new
 * @method POST
 * @access private (only admin)
 */
const createDoctor = async (req, res, next) => {
  try {
    // Admin only: enforced by requireAdmin on the route.
    const { fullName, specialtyId, bio } = req.body;

    if (!fullName) {
      return fail(res, 400, "All fields are required", "ALL_FIELDS_REQUIRED");
    }
    // A doctor always belongs to a specialty: the clinic needs one first.
    if (!specialtyId) {
      return fail(res, 400, "A specialty is required", "SPECIALTY_REQUIRED");
    }

    const emailInput = readOptionalEmail(req.body.email);
    if (emailInput.error) {
      return fail(res, 400, "Invalid email", emailInput.error);
    }
    const phoneInput = readOptionalPhone(req.body.phone, req.body.country);
    if (phoneInput.error) {
      return fail(res, 400, "Invalid phone format", phoneInput.error);
    }
    const email = emailInput.value;
    const phone = phoneInput.value;

    const selectedSpecialty = await resolveActiveSpecialty(specialtyId);

    const contactFilters = [];
    if (email) contactFilters.push({ email });
    if (phone) contactFilters.push({ phone });
    const existingDoctor = contactFilters.length
      ? await Doctor.findOne({ $or: contactFilters })
      : null;
    if (existingDoctor) {
      return sendDoctorConflict(
        res,
        email && existingDoctor.email === email ? "email" : "phone"
      );
    }
    try {
      await assertPhoneFreeForDoctor(phone);
    } catch (error) {
      if (error instanceof PhoneInUseError) return sendPhoneInUse(res);
      throw error;
    }

    const session = await mongoose.startSession();
    let doctor;
    try {
      session.startTransaction();
      [doctor] = await Doctor.create(
        [
          {
            fullName,
            ...(email ? { email } : {}),
            ...(phone ? { phone } : {}),
            bio,
            specialtyId: selectedSpecialty._id,
          },
        ],
        { session }
      );
      await syncOwnerContacts({
        ownerType: "Doctor",
        ownerId: doctor._id,
        email: doctor.email,
        phone: doctor.phone,
        session,
      });
      await recordAdminAction({
        actorUserId: req.userId,
        action: "doctor.create",
        targetType: "Doctor",
        targetId: doctor._id,
        meta: { specialtyId: doctor.specialtyId },
      }, { session });
      await session.commitTransaction();
    } catch (error) {
      if (session.inTransaction()) {
        await session.abortTransaction();
      }
      if (error instanceof ContactConflictError) {
        return sendContactConflict(res);
      }
      throw error;
    } finally {
      await session.endSession();
    }

    return res.status(201).json({
      status: httpStatusText.SUCCESS,
      data: {
        doctor,
      },
    });
  } catch (error) {
    if (handleDoctorWriteError(error, res)) return;
    return next(error);
  }
};

/**
 *
 * @desc Get All Doctor
 * @rout /doctor/doctors
 * @method GET
 * @access private (Only admin)
 */

const getAllDoctor = async (req, res) => {
  const { page, limit, skip } = getPagination(req);
  const [doctors, total] = await Promise.all([
    Doctor.find().populate("specialtyId").sort({ fullName: 1 }).skip(skip).limit(limit),
    Doctor.countDocuments(),
  ]);

  res.status(200).json({
    status: httpStatusText.SUCCESS,
    data: {
      doctors,
      pagination: buildPagination(page, limit, total),
    },
  });
};

/**
 *
 * @desc Get Doctor By Id
 * @rout /doctor/doctors/:id
 * @method Get
 * @access private (only admin)
 */

const getDoctorById = async (req, res) => {
  const doctor = await Doctor.findById(req.params.id).populate("specialtyId");
  if (!doctor) {
    return fail(res, 404, "doctor not found", "DOCTOR_NOT_FOUND");
  }
  res.status(200).json({
    status: httpStatusText.SUCCESS,
    data: {
      doctor,
    },
  });
};

/**
 *
 * @desc Get Doctor patients
 * @rout /doctor/doctors/:id/patients
 * @method Get
 * @access private (only admin)
 */

const getDoctorPatients = async (req, res) => {
  try {
    const doctorPatients = await deriveDoctorPatients(req.params.id, {
      actor: req.user,
    });
    return res.status(200).json({
      status: httpStatusText.SUCCESS,
      data: { doctorPatients },
    });
  } catch (error) {
    if (error.code === "DOCTOR_NOT_FOUND") {
      return fail(res, 404, error.message, error.code);
    }
    if (error.code === "SPECIALTY_OUT_OF_SCOPE") {
      return fail(res, 403, error.message, error.code);
    }
    throw error;
  }
};

/**
 * @desc Public doctor directory (active doctors of active specialties)
 * @route GET /doctor?specialtyId=&page=&limit=
 * @access public, safe projection only
 */
const listPublicDoctors = async (req, res) => {
  try {
    const data = await doctorService.listPublicDoctors({
      specialtyId: req.query.specialtyId,
      page: req.query.page,
      limit: req.query.limit,
    });
    return res.status(200).json({ status: httpStatusText.SUCCESS, data });
  } catch (error) {
    if (error.code === "VALIDATION_ERROR") {
      return fail(res, 400, error.message, error.code);
    }
    throw error;
  }
};

/**
 * @desc Public doctor detail
 * @route GET /doctor/:id
 * @access public, safe projection only
 */
const getPublicDoctor = async (req, res) => {
  try {
    const doctor = await doctorService.getPublicDoctor(req.params.id);
    return res.status(200).json({ status: httpStatusText.SUCCESS, data: { doctor } });
  } catch (error) {
    if (error.code === "DOCTOR_NOT_FOUND") {
      return fail(res, 404, error.message, error.code);
    }
    throw error;
  }
};

/**
 *
 * @desc Update Doctor
 * @rout /doctor/doctors/:id
 * @method PUT
 * @access private (only Admin)
 */

const updateDoctor = async (req, res, next) => {
  try {
    const doctorId = req.params.id;
    const doctor = await Doctor.findById(doctorId);
    if (!doctor) {
      return fail(res, 404, "doctor not found", "DOCTOR_NOT_FOUND");
    }

    // On ne modifie que les champs envoyés
    const updates = {};

    if (req.body.fullName !== undefined) updates.fullName = req.body.fullName;
    if (req.body.bio !== undefined) updates.bio = req.body.bio;

    if (req.body.specialtyId !== undefined) {
      const selectedSpecialty = await resolveActiveSpecialty(req.body.specialtyId);
      updates.specialtyId = selectedSpecialty._id;
    }

    // Contacts are optional: an empty value removes them.
    if (req.body.email !== undefined) {
      const emailInput = readOptionalEmail(req.body.email);
      if (emailInput.error) {
        return fail(res, 400, "Invalid email", emailInput.error);
      }
      updates.email = emailInput.value;
    }

    if (req.body.phone !== undefined) {
      const phoneInput = readOptionalPhone(req.body.phone, req.body.country);
      if (phoneInput.error) {
        return fail(res, 400, "Invalid phone format", phoneInput.error);
      }
      updates.phone = phoneInput.value;
    }

    // Doublons : on exclut le médecin qu'on est en train de modifier
    const conflictFilters = [];
    if (updates.email) conflictFilters.push({ email: updates.email });
    if (updates.phone) conflictFilters.push({ phone: updates.phone });

    if (conflictFilters.length) {
      const existingDoctor = await Doctor.findOne({
        _id: { $ne: doctorId },
        $or: conflictFilters,
      });
      if (existingDoctor) {
        return sendDoctorConflict(
          res,
          updates.email && existingDoctor.email === updates.email
            ? "email"
            : "phone"
        );
      }
    }
    if (updates.phone) {
      try {
        await assertPhoneFreeForDoctor(updates.phone);
      } catch (error) {
        if (error instanceof PhoneInUseError) return sendPhoneInUse(res);
        throw error;
      }
    }

    const session = await mongoose.startSession();
    let updatedDoctor;
    try {
      session.startTransaction();
      updatedDoctor = await Doctor.findByIdAndUpdate(
        doctorId,
        { $set: updates },
        { returnDocument: "after", runValidators: true, context: "query", session }
      );
      await syncOwnerContacts({
        ownerType: "Doctor",
        ownerId: doctorId,
        email: updatedDoctor.email,
        phone: updatedDoctor.phone,
        session,
      });
      await recordAdminAction({
        actorUserId: req.userId,
        action: "doctor.update",
        targetType: "Doctor",
        targetId: updatedDoctor._id,
        meta: { fields: Object.keys(updates) },
      }, { session });
      await session.commitTransaction();
    } catch (error) {
      if (session.inTransaction()) {
        await session.abortTransaction();
      }
      if (error instanceof ContactConflictError) {
        return sendContactConflict(res);
      }
      throw error;
    } finally {
      await session.endSession();
    }

    res.status(200).json({
      status: httpStatusText.SUCCESS,
      data: {
        doctor: updatedDoctor,
      },
    });
  } catch (error) {
    if (handleDoctorWriteError(error, res)) return;
    return next(error);
  }
};

/**
 *
 * @desc Delete Doctor
 * @rout /doctor/doctors/:id
 * @method DELETE
 * @access private (only Admin)
 */
const deleteDoctor = async (req, res, next) => {
  try {
    await doctorService.deleteDoctor(req.params.id, { actorId: req.userId });

    res.status(200).json({
      status: httpStatusText.SUCCESS,
      data: {
        doctor: null,
      },
    });
  } catch (error) {
    if (handleDoctorWriteError(error, res)) return;
    return next(error);
  }
};

const suspendDoctor = async (req, res, next) => {
  try {
    const result = await doctorService.suspendDoctor(
      req.params.id,
      typeof req.body.reason === "string" ? req.body.reason.trim() : "",
      { actorId: req.userId }
    );
    return res.status(200).json({
      status: httpStatusText.SUCCESS,
      data: { doctor: result.doctor, notificationsSent: result.notificationsSent },
    });
  } catch (error) {
    if (handleDoctorWriteError(error, res)) return;
    return next(error);
  }
};

const reactivateDoctor = async (req, res, next) => {
  try {
    const doctor = await doctorService.reactivateDoctor(req.params.id, { actorId: req.userId });
    return res.status(200).json({
      status: httpStatusText.SUCCESS,
      data: { doctor },
    });
  } catch (error) {
    if (handleDoctorWriteError(error, res)) return;
    return next(error);
  }
};

/**
 *
 * @desc Upload Doctor image
 * @rout /doctor//upload-doctor-image
 * @method POST
 * @access private (only admin)
 */

const profilePhotoUpload = async (req, res) => {
  //GET doctor from db
  const doctor = await Doctor.findById(req.params.id);
  if (!doctor) {
    return fail(res, 404, "doctor not found", "DOCTOR_NOT_FOUND");
  }
  if (!req.file) {
    return fail(res, 400, "Send a photo", "NO_PHOTO");
  }
  //GET img path
  const imagepath = path.join(__dirname, `../images/${req.file.filename}`);

  try {
    const uploadToCloudinary = await cloudinaryUploadImg(imagepath);

    if (doctor.profilePhoto.publicId !== null) {
      await cloudinaryDeleteImg(doctor.profilePhoto.publicId);
    }

    doctor.profilePhoto = {
      url: uploadToCloudinary.secure_url,
      publicId: uploadToCloudinary.public_id,
    };
    await doctor.save();
    await doctorService.auditDoctor(req.userId, "doctor.photo_update", doctor._id);

    return res.status(200).json({
      status: httpStatusText.SUCCESS,
      data: {
        profilePhoto: {
          url: uploadToCloudinary.secure_url,
          publicId: uploadToCloudinary.public_id,
        },
      },
    });
  } finally {
    if (fs.existsSync(imagepath)) {
      try {
        fs.unlinkSync(imagepath);
      } catch (cleanupError) {
        logger.error("temporary doctor image cleanup failed", { error: cleanupError });
      }
    }
  }
};

// T30: schedule and absences (admin). The service throws ClinicConfigError
// (status, code, details) for every expected failure.
const handleSchedule = (work) => async (req, res) => {
  try {
    const data = await work(req);
    return res.status(data.statusCode || 200).json({
      status: httpStatusText.SUCCESS,
      data: data.body,
    });
  } catch (error) {
    if (error instanceof ClinicConfigError) {
      return fail(res, error.status, error.message, error.code, error.details);
    }
    throw error;
  }
};

// GET /doctor/:id/schedule
const getDoctorSchedule = handleSchedule(async (req) => ({
  body: { schedule: await doctorScheduleService.getDoctorSchedule({ doctorId: req.params.id }) },
}));

// PUT /doctor/:id/schedule: returns { schedule, conflicts }
const updateDoctorSchedule = handleSchedule(async (req) => ({
  body: await doctorScheduleService.updateDoctorSchedule({
    doctorId: req.params.id,
    body: req.body,
    actorId: req.userId,
  }),
}));

// GET /doctor/:id/absences?from=&to=
const listDoctorAbsences = handleSchedule(async (req) => ({
  body: {
    absences: await doctorScheduleService.listAbsences({
      doctorId: req.params.id,
      from: typeof req.query.from === "string" ? req.query.from : undefined,
      to: typeof req.query.to === "string" ? req.query.to : undefined,
    }),
  },
}));

// POST /doctor/:id/absences: returns { absence, conflicts }
const createDoctorAbsence = handleSchedule(async (req) => ({
  statusCode: 201,
  body: await doctorScheduleService.createAbsence({
    doctorId: req.params.id,
    body: req.body,
    actorId: req.userId,
  }),
}));

// DELETE /doctor/:id/absences/:absenceId: returns { conflicts }
const deleteDoctorAbsence = handleSchedule(async (req) => ({
  body: await doctorScheduleService.deleteAbsence({
    doctorId: req.params.id,
    absenceId: req.params.absenceId,
    actorId: req.userId,
  }),
}));

// T32: GET /doctor/:id/availability?from=&to= (public): { days: [{date, slots}] }
const getDoctorAvailability = handleSchedule(async (req) => ({
  body: await availabilityService.getDoctorAvailability({
    doctorId: req.params.id,
    from: typeof req.query.from === "string" ? req.query.from : undefined,
    to: typeof req.query.to === "string" ? req.query.to : undefined,
  }),
}));

module.exports = {
  getDoctorAvailability,
  getDoctorSchedule,
  updateDoctorSchedule,
  listDoctorAbsences,
  createDoctorAbsence,
  deleteDoctorAbsence,
  createDoctor,
  getAllDoctor,
  getDoctorById,
  getDoctorPatients,
  listPublicDoctors,
  getPublicDoctor,
  updateDoctor,
  deleteDoctor,
  suspendDoctor,
  reactivateDoctor,
  profilePhotoUpload,
};
