const User = require("../models/User");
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
  ContactConflictError,
  syncOwnerContacts,
} = require("../services/contactRegistryService");
const doctorService = require("../services/doctorService");
const { getDoctorPatients: deriveDoctorPatients } = require("../services/doctorPatientService");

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

// Réponse d'erreur uniforme : title (lisible, logs) + code (stable, traduit par le frontend)
const fail = (res, status, title, code) =>
  res.status(status).json({
    status: httpStatusText.FAIL,
    data: { title, code },
  });

const sendDoctorConflict = (res, field) =>
  field === "email"
    ? fail(res, 409, "Doctor email already exists", "DOCTOR_EMAIL_EXISTS")
    : fail(res, 409, "Doctor phone already exists", "DOCTOR_PHONE_EXISTS");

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
    // Idéalement à factoriser dans un middleware isAdmin réutilisable
    const creator = await User.findById(req.userId);
    if (
      !creator ||
      (creator.isAdmin !== true && !creator.roles?.includes("admin"))
    ) {
      return fail(res, 403, "Only admin can create Doctor", "FORBIDDEN");
    }

    const { fullName, specialty, specialtyId, bio } = req.body;
    const email =
      typeof req.body.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    if (!fullName || !email || !req.body.phone || (!specialty && !specialtyId)) {
      return fail(res, 400, "All fields are required", "ALL_FIELDS_REQUIRED");
    }

    const phone = normalizePhone(
      req.body.phone,
      req.body.country || DEFAULT_PHONE_COUNTRY
    );
    if (!phone) {
      return fail(res, 400, "Invalid phone format", "INVALID_PHONE");
    }

    const selectedSpecialty = await resolveActiveSpecialty(specialtyId || specialty);

    const existingDoctor = await Doctor.findOne({ $or: [{ email }, { phone }] });
    if (existingDoctor) {
      return sendDoctorConflict(
        res,
        existingDoctor.email === email ? "email" : "phone"
      );
    }

    const session = await mongoose.startSession();
    let doctor;
    try {
      session.startTransaction();
      [doctor] = await Doctor.create(
        [
          {
            fullName,
            email,
            phone,
            bio,
            specialtyId: selectedSpecialty._id,
            specialty: selectedSpecialty.name.en,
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
 *
 * @desc Get Doctors specialties
 * @rout /doctor/doctors/specialty/:specialty
 * @method Get
 * @access public
 */

const getDoctorsBySpecialty = async (req, res) => {
  try {
    const { specialty } = req.params;
    const selectedSpecialty = await resolveActiveSpecialty(decodeURIComponent(specialty));
    const specialtyFilter = { specialtyId: selectedSpecialty._id };
    const { page, limit, skip } = getPagination(req);
    const [doctors, total] = await Promise.all([
      Doctor.find({ ...specialtyFilter, status: { $ne: "suspended" } })
        .populate("specialtyId")
        .sort({ fullName: 1 })
        .skip(skip)
        .limit(limit),
      Doctor.countDocuments({ ...specialtyFilter, status: { $ne: "suspended" } }),
    ]);

    res.status(200).json({
      status: httpStatusText.SUCCESS,
      data: {
        doctors,
        pagination: buildPagination(page, limit, total),
      },
    });
  } catch (err) {
    if (err.code === "SPECIALTY_NOT_FOUND") {
      return fail(res, 404, err.message, err.code);
    }
    if (err.code === "SPECIALTY_INACTIVE") {
      return fail(res, 400, err.message, err.code);
    }
    return fail(res, 500, "Unable to fetch doctors", "INTERNAL_SERVER_ERROR");
  }
};
/**
 *
 * @desc Get Doctors By Specialty
 * @rout /doctor/doctors?specialty="specialty-Name"
 * @method Get
 * @access public
 */

const getSpecialties = async (req, res) => {
    const specialties = await Doctor.find({ specialtyId: { $exists: true } })
      .populate("specialtyId")
      .distinct("specialtyId");
  if (!specialties.length) {
    return fail(res, 404, "Add specialty first", "NO_SPECIALTIES");
  }

  res.status(200).json({
    status: httpStatusText.SUCCESS,
    data: {
        specialties: specialties.map(String),
    },
  });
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
    // Droits d'abord, pour ne rien révéler à un non-admin
    if (req.isAdmin !== true) {
      return fail(res, 403, "you are not authorized", "FORBIDDEN");
    }

    const doctorId = req.params.id;
    const doctor = await Doctor.findById(doctorId);
    if (!doctor) {
      return fail(res, 404, "doctor not found", "DOCTOR_NOT_FOUND");
    }

    // On ne modifie que les champs envoyés
    const updates = {};

    if (req.body.fullName !== undefined) updates.fullName = req.body.fullName;
    if (req.body.bio !== undefined) updates.bio = req.body.bio;

    if (req.body.specialtyId !== undefined || req.body.specialty !== undefined) {
      const selectedSpecialty = await resolveActiveSpecialty(
        req.body.specialtyId || req.body.specialty
      );
      updates.specialtyId = selectedSpecialty._id;
      // Compatibility read for clients that still consume the legacy string.
      updates.specialty = selectedSpecialty.name.en;
    }

    if (req.body.email !== undefined) {
      const email =
        typeof req.body.email === "string"
          ? req.body.email.trim().toLowerCase()
          : "";
      if (!email) {
        return fail(res, 400, "All fields are required", "ALL_FIELDS_REQUIRED");
      }
      updates.email = email;
    }

    if (req.body.phone !== undefined) {
      const phone = normalizePhone(
        req.body.phone,
        req.body.country || DEFAULT_PHONE_COUNTRY
      );
      if (!phone) {
        return fail(res, 400, "Invalid phone format", "INVALID_PHONE");
      }
      updates.phone = phone;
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

    const session = await mongoose.startSession();
    let updatedDoctor;
    try {
      session.startTransaction();
      updatedDoctor = await Doctor.findByIdAndUpdate(
        doctorId,
        { $set: updates },
        { new: true, runValidators: true, context: "query", session }
      );
      await syncOwnerContacts({
        ownerType: "Doctor",
        ownerId: doctorId,
        email: updatedDoctor.email,
        phone: updatedDoctor.phone,
        session,
      });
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
    if (req.isAdmin !== true) {
      return fail(res, 403, "you are not authorized", "FORBIDDEN");
    }

    await doctorService.deleteDoctor(req.params.id);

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
    if (req.isAdmin !== true) return fail(res, 403, "you are not authorized", "FORBIDDEN");
    const result = await doctorService.suspendDoctor(
      req.params.id,
      typeof req.body.reason === "string" ? req.body.reason.trim() : ""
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
    if (req.isAdmin !== true) return fail(res, 403, "you are not authorized", "FORBIDDEN");
    const doctor = await doctorService.reactivateDoctor(req.params.id);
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
        console.error("Temporary doctor image cleanup failed:", cleanupError);
      }
    }
  }
};

module.exports = {
  createDoctor,
  getAllDoctor,
  getDoctorById,
  getDoctorPatients,
  getDoctorsBySpecialty,
  getSpecialties,
  updateDoctor,
  deleteDoctor,
  suspendDoctor,
  reactivateDoctor,
  profilePhotoUpload,
};
