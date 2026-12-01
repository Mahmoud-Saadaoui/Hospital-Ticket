const mongoose = require("mongoose");
const ContactRegistry = require("../models/ContactRegistry");
const User = require("../models/User");
const {
  ContactConflictError,
  contactEntries,
  syncOwnerContacts,
} = require("../services/contactRegistryService");
const {
  buildContactBackfillPlan,
} = require("../migrations/task06-backfill-contact-registry");

describe("TASK-06 contact registry", () => {
  beforeAll(async () => {
    await ContactRegistry.createCollection();
    await ContactRegistry.syncIndexes();
  });

  it("creates email entries for Users and email/phone entries for Doctors/Staff", () => {
    const userEntries = contactEntries({
      ownerType: "User",
      ownerId: new mongoose.Types.ObjectId(),
      email: "patient@example.com",
      phone: "+21622123456",
    });
    const doctorEntries = contactEntries({
      ownerType: "Doctor",
      ownerId: new mongoose.Types.ObjectId(),
      email: "doctor@example.com",
      phone: "+21670123456",
    });

    expect(userEntries.map(({ kind }) => kind)).toEqual(["email"]);
    expect(doctorEntries.map(({ kind }) => kind)).toEqual(["email", "phone"]);
  });

  it("reserves contacts transactionally and removes a replaced contact", async () => {
    const session = await mongoose.startSession();
    const user = await User.create({
      name: "Registry Test",
      email: "old@example.com",
      phone: "+21622123456",
      password: "hashed-value",
    });

    try {
      session.startTransaction();
      await syncOwnerContacts({
        ownerType: "User",
        ownerId: user._id,
        email: "old@example.com",
        phone: user.phone,
        session,
      });
      await session.commitTransaction();
    } finally {
      await session.endSession();
    }

    const updateSession = await mongoose.startSession();
    try {
      updateSession.startTransaction();
      await syncOwnerContacts({
        ownerType: "User",
        ownerId: user._id,
        email: "new@example.com",
        phone: user.phone,
        session: updateSession,
      });
      await updateSession.commitTransaction();
    } finally {
      await updateSession.endSession();
    }

    await expect(
      ContactRegistry.exists({
        ownerId: user._id,
        kind: "email",
        normalizedValue: "new@example.com",
      })
    ).resolves.toBeTruthy();
    await expect(
      ContactRegistry.exists({
        ownerId: user._id,
        kind: "email",
        normalizedValue: "old@example.com",
      })
    ).resolves.toBeFalsy();
  });

  it("rejects a contact already owned by another registry entry", async () => {
    const firstOwner = new mongoose.Types.ObjectId();
    const secondOwner = new mongoose.Types.ObjectId();
    const session = await mongoose.startSession();

    try {
      session.startTransaction();
      await syncOwnerContacts({
        ownerType: "Doctor",
        ownerId: firstOwner,
        email: "shared@example.com",
        phone: "+21670123456",
        session,
      });
      await session.commitTransaction();
    } finally {
      await session.endSession();
    }

    const conflictSession = await mongoose.startSession();
    try {
      conflictSession.startTransaction();
      await expect(
        syncOwnerContacts({
          ownerType: "Staff",
          ownerId: secondOwner,
          email: "shared@example.com",
          phone: "+21670123457",
          session: conflictSession,
        })
      ).rejects.toBeInstanceOf(ContactConflictError);
      await conflictSession.abortTransaction();
    } finally {
      await conflictSession.endSession();
    }
  });

  it("rejects a User email change to an existing Doctor contact", async () => {
    const doctorOwner = new mongoose.Types.ObjectId();
    const userOwner = new mongoose.Types.ObjectId();
    const session = await mongoose.startSession();

    try {
      session.startTransaction();
      await syncOwnerContacts({
        ownerType: "Doctor",
        ownerId: doctorOwner,
        email: "doctor-contact@example.com",
        phone: "+21670123458",
        session,
      });
      await session.commitTransaction();
    } finally {
      await session.endSession();
    }

    const conflictSession = await mongoose.startSession();
    try {
      conflictSession.startTransaction();
      await expect(
        syncOwnerContacts({
          ownerType: "User",
          ownerId: userOwner,
          email: "doctor-contact@example.com",
          phone: "+21622123457",
          session: conflictSession,
        })
      ).rejects.toBeInstanceOf(ContactConflictError);
      await conflictSession.abortTransaction();
    } finally {
      await conflictSession.endSession();
    }
  });

  it("previews legacy User and Doctor registry entries without writes", () => {
    const plan = buildContactBackfillPlan({
      users: [{ _id: "user-1", email: "shared@example.com" }],
      doctors: [
        {
          _id: "doctor-1",
          email: "SHARED@example.com",
          phone: "+21670123456",
        },
      ],
    });

    expect(plan.writesPerformed).toBe(0);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0].key).toBe("email:shared@example.com");
    expect(plan.entries).toHaveLength(3);
  });
});
