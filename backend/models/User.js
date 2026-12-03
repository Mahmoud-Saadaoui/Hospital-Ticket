const mongoose = require("mongoose");
const {
  applyNormalizedContactFields,
  registerContactUpdateHooks,
} = require("../services/identityService");
const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    emailNormalized: {
      type: String,
      trim: true,
      default: null,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    phone: {
      type: String,
      trim: true,
    },
    phoneNormalized: {
      type: String,
      trim: true,
      default: null,
    },
    password: {
      type: String,
      required: true,
      select: false,
    },
    passwordResetCode: String,
    passwordResetExpires: Date,
    passwordResetVerified: Boolean,
    profilePhoto: {
      type: Object,
      default: {
        url: "",
        publicId: null,
      },
    },
    isAdmin: {
      type: Boolean,
      default: false,
    },
    legacyIsAdmin: {
      type: Boolean,
      default: false,
    },
    roles: {
      type: [{ type: String, enum: ["admin", "staff", "patient"] }],
      default: undefined,
    },
    specialtyIds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "Specialty",
    }],
    isActive: {
      type: Boolean,
      default: true,
    },
    createdByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    patientProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PatientProfile",
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

userSchema.pre("validate", function normalizeContacts(next) {
  applyNormalizedContactFields(this);
  this.legacyIsAdmin = this.isAdmin === true;
  if (!Array.isArray(this.roles) || this.roles.length === 0) {
    this.roles = this.isAdmin === true ? ["admin"] : ["patient"];
  }
  next();
});

registerContactUpdateHooks(userSchema); 

module.exports = mongoose.model("User", userSchema);
