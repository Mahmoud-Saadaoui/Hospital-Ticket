const mongoose = require("mongoose");
const User = require("../models/User");
const RefreshSession = require("../models/RefreshSession");
const {
  createRefreshSession,
  validateRefreshSession,
  revokeRefreshSession,
  revokeUserSessions,
} = require("../services/refreshSessionService");

describe("TASK-21 refresh session baseline", () => {
  const createUser = () =>
    User.create({
      name: "Session user",
      email: `session-${new mongoose.Types.ObjectId()}@example.com`,
      password: "hashed",
      roles: ["staff"],
    });

  it("validates a session without storing the raw refresh token", async () => {
    const user = await createUser();
    const { token, session } = await createRefreshSession(user._id);
    expect(session.tokenHash).toBeUndefined();
    expect(await RefreshSession.findById(session._id).select("+tokenHash")).toMatchObject({
      tokenHash: expect.not.stringContaining(token),
      userId: user._id,
    });
    await expect(validateRefreshSession(token)).resolves.toMatchObject({
      user: expect.objectContaining({ _id: user._id }),
    });
  });

  it("rejects revoked and inactive-account sessions", async () => {
    const user = await createUser();
    const first = await createRefreshSession(user._id);
    await revokeRefreshSession(first.token, "logout");
    await expect(validateRefreshSession(first.token)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });

    const second = await createRefreshSession(user._id);
    user.isActive = false;
    await user.save();
    await expect(validateRefreshSession(second.token)).rejects.toMatchObject({
      code: "ACCOUNT_INACTIVE",
    });
  });

  it("revokes all sessions for staff deactivation or password reset", async () => {
    const user = await createUser();
    const first = await createRefreshSession(user._id);
    const second = await createRefreshSession(user._id);
    await revokeUserSessions(user._id, "staff_deactivated");
    await expect(validateRefreshSession(first.token)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(validateRefreshSession(second.token)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});
