const request = require("supertest");
const bcrypt = require("bcrypt");
const mongoose = require("mongoose");
const User = require("../models/User");
const RefreshSession = require("../models/RefreshSession");
const { createApp } = require("../app");
const {
  hashToken,
  createRefreshSession,
  rotateRefreshSession,
  ROTATION_GRACE_MS,
} = require("../services/refreshSessionService");

const PASSWORD = "Correct-Horse-9";
const SECRET = "x".repeat(40);
const ORIGIN = "http://localhost:5173";
const CSRF = "c".repeat(64);

const uid = () => String(new mongoose.Types.ObjectId()).slice(-8);

const createStaff = async () =>
  User.create({
    name: "Staff",
    username: `s-${uid()}`,
    password: await bcrypt.hash(PASSWORD, 4),
    roles: ["staff"],
  });

const jwtCookie = (res) =>
  res.headers["set-cookie"]?.find((c) => c.startsWith("jwt="))?.split(";")[0];

const refreshWith = (cookie) =>
  request(createApp())
    .get("/auth/refresh")
    .set("Origin", ORIGIN)
    .set("x-csrf-token", CSRF)
    .set("Cookie", [cookie, `csrfToken=${CSRF}`]);

const login = async (user) => {
  const res = await request(createApp())
    .post("/auth/login")
    .send({ identifier: user.username, password: PASSWORD });
  expect(res.status).toBe(200);
  return jwtCookie(res);
};

const tokenOf = (cookie) => decodeURIComponent(cookie.slice("jwt=".length));

let previousOrigin;

beforeAll(() => {
  process.env.ACCESS_TOKEN_SECRET ??= SECRET;
  process.env.REFRESH_TOKEN_SECRET ??= SECRET;
  previousOrigin = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = ORIGIN;
});

afterAll(() => {
  if (previousOrigin === undefined) delete process.env.APP_ORIGIN;
  else process.env.APP_ORIGIN = previousOrigin;
});

describe("T22 refresh-token rotation", () => {
  it("each refresh issues a new token and revokes the old one with replacedBy", async () => {
    const user = await createStaff();
    const first = await login(user);

    const res = await refreshWith(first);
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    const second = jwtCookie(res);
    expect(second).toBeDefined();
    expect(second).not.toBe(first);

    const oldSession = await RefreshSession.findOne({ tokenHash: hashToken(tokenOf(first)) });
    const newSession = await RefreshSession.findOne({ tokenHash: hashToken(tokenOf(second)) });
    expect(oldSession.revokedAt).toBeInstanceOf(Date);
    expect(oldSession.revokedReason).toBe("rotated");
    expect(String(oldSession.replacedBy)).toBe(String(newSession._id));
    expect(newSession.revokedAt).toBeNull();

    // The new token keeps working and rotates again.
    const again = await refreshWith(second);
    expect(again.status).toBe(200);
    expect(jwtCookie(again)).not.toBe(second);
  });

  it("presenting a revoked token revokes every session of the user and returns 401", async () => {
    const user = await createStaff();
    const otherDevice = await createRefreshSession(user._id);
    const stolen = await createRefreshSession(user._id);
    const past = new Date(Date.now() - ROTATION_GRACE_MS - 1000);

    // The legitimate client rotated the stolen token a while ago.
    const { token: current } = await rotateRefreshSession(stolen.token, { now: past });

    const replay = await refreshWith(`jwt=${stolen.token}`);
    expect(replay.status).toBe(401);
    expect(replay.body.data.code).toBe("UNAUTHORIZED");
    expect(jwtCookie(replay)).toBeUndefined();

    expect(await RefreshSession.countDocuments({ userId: user._id, revokedAt: null })).toBe(0);
    expect((await refreshWith(`jwt=${current}`)).status).toBe(401);
    expect((await refreshWith(`jwt=${otherDevice.token}`)).status).toBe(401);
    const reasons = await RefreshSession.find({ userId: user._id }).distinct("revokedReason");
    expect(reasons).toContain("reuse_detected");
  });

  it("a logged-out token presented again also revokes everything", async () => {
    const user = await createStaff();
    const cookie = await login(user);
    const otherDevice = await createRefreshSession(user._id);

    const logout = await request(createApp())
      .post("/auth/logout")
      .set("Origin", ORIGIN)
      .set("x-csrf-token", CSRF)
      .set("Cookie", [cookie, `csrfToken=${CSRF}`]);
    expect(logout.status).toBe(200);

    expect((await refreshWith(cookie)).status).toBe(401);
    expect((await refreshWith(`jwt=${otherDevice.token}`)).status).toBe(401);
  });

  it("a parallel refresh with the same token gets 401 without logging the user out", async () => {
    const user = await createStaff();
    const cookie = await login(user);

    const [a, b] = await Promise.all([refreshWith(cookie), refreshWith(cookie)]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 401]);
    const winner = a.status === 200 ? a : b;

    // Exactly one new session exists and it still works.
    expect(await RefreshSession.countDocuments({ userId: user._id, revokedAt: null })).toBe(1);
    expect((await refreshWith(jwtCookie(winner))).status).toBe(200);
  });

  it("an unknown or expired token returns 401", async () => {
    const user = await createStaff();
    expect((await refreshWith("jwt=not-a-real-token")).status).toBe(401);

    const { token } = await createRefreshSession(user._id, {
      now: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
    });
    expect((await refreshWith(`jwt=${token}`)).status).toBe(401);
  });

  it("expired sessions are removed by a TTL index on expiresAt", async () => {
    await RefreshSession.syncIndexes();
    const indexes = await RefreshSession.collection.indexes();
    const ttl = indexes.find((i) => i.key?.expiresAt === 1);
    expect(ttl).toBeDefined();
    expect(ttl.expireAfterSeconds).toBe(0);
  });
});
