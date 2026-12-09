const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const User = require("../models/User");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const ClinicConfig = require("../models/ClinicConfig");
const ContactRegistry = require("../models/ContactRegistry");
const {
  createStaff,
  listStaff,
  setStaffActive,
} = require("../services/staffService");
const { loadCurrentUser } = require("../services/scopeService");

describe("TASK-17 direct staff creation", () => {
  let admin;
  let specialty;

  beforeEach(async () => {
    admin = await User.create({
      name: "Admin",
      email: `admin-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
      roles: ["admin"],
    });
    specialty = await Specialty.create({
      key: "general",
      name: { fr: "Général", en: "General", ar: "عام" },
    });
    await ClinicConfig.create({ specialtyMode: "multi" });
  });

  it("creates an active staff account with an immediate-login hash and no password output", async () => {
    const result = await createStaff({
      name: "Reception staff",
      username: "reception",
      email: "staff@example.com",
      password: "StrongPass1",
      specialtyIds: [specialty._id],
      createdByUserId: admin._id,
    });

    expect(result.password).toBeUndefined();
    expect(result.roles).toEqual(["staff"]);
    expect(result.isActive).toBe(true);
    expect(result.emailVerified).toBe(true);
    const stored = await User.findById(result._id).select("+password");
    expect(await bcrypt.compare("StrongPass1", stored.password)).toBe(true);
    await expect(ContactRegistry.exists({
      ownerType: "User",
      ownerId: result._id,
      kind: "email",
      normalizedValue: "staff@example.com",
    })).resolves.toBeTruthy();
  });

  it("rejects weak passwords and missing multi-specialty scope", async () => {
    await expect(createStaff({
      name: "Weak",
      username: "weak",
      email: "weak@example.com",
      password: "weak",
      specialtyIds: [specialty._id],
      createdByUserId: admin._id,
    })).rejects.toMatchObject({ code: "WEAK_PASSWORD" });

    await expect(createStaff({
      name: "No scope",
      username: "noscope",
      email: "noscope@example.com",
      password: "StrongPass1",
      specialtyIds: [],
      createdByUserId: admin._id,
    })).rejects.toMatchObject({ code: "SCOPE_REQUIRED" });
  });

  it("rejects duplicate email across Users and Doctors", async () => {
    await User.create({
      name: "Existing",
      email: "duplicate@example.com",
      password: "hashed",
    });
    await expect(createStaff({
      name: "Duplicate",
      username: "duplicate",
      email: "duplicate@example.com",
      password: "StrongPass1",
      specialtyIds: [specialty._id],
      createdByUserId: admin._id,
    })).rejects.toMatchObject({ code: "STAFF_EMAIL_EXISTS" });

    await Doctor.create({
      fullName: "Directory",
      specialtyId: specialty._id,
      specialty: specialty.name.en,
      email: "doctor@example.com",
      phone: "+21622123456",
    });
    await expect(createStaff({
      name: "Doctor duplicate",
      username: "docdup",
      email: "doctor@example.com",
      password: "StrongPass1",
      specialtyIds: [specialty._id],
      createdByUserId: admin._id,
    })).rejects.toMatchObject({ code: "STAFF_EMAIL_EXISTS" });
  });

  it("lists staff without passwords and can deactivate/reactivate them", async () => {
    const staff = await createStaff({
      name: "Managed staff",
      username: "managed",
      email: "managed@example.com",
      password: "StrongPass1",
      specialtyIds: [specialty._id],
      createdByUserId: admin._id,
    });
    expect(await listStaff()).toEqual([
      expect.objectContaining({ _id: staff._id, roles: ["staff"] }),
    ]);
    expect(await setStaffActive(staff._id, false)).toMatchObject({ isActive: false });
    await expect(loadCurrentUser(staff._id)).resolves.toBeNull();
    expect(await setStaffActive(staff._id, true)).toMatchObject({ isActive: true });
  });
});
