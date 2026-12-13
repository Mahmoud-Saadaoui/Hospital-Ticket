import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ post: vi.fn(), patch: vi.fn() }));
vi.mock("../api/axiosInstance", () => ({ default: { post: mocks.post, patch: mocks.patch } }));

const { createStaff, updateStaff } = await import("../api/usersApi");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.post.mockResolvedValue({ data: {} });
  mocks.patch.mockResolvedValue({ data: {} });
});

describe("staff API payload", () => {
  it("sends the username and the all-specialties flag when creating staff", async () => {
    await createStaff({
      name: "Amal",
      username: "staff-one-11",
      email: "a@b.c",
      password: "Secret-123",
      specialtyIds: [],
      allSpecialties: true,
    });
    expect(mocks.post).toHaveBeenCalledWith("/users/staff", {
      name: "Amal",
      username: "staff-one-11",
      email: "a@b.c",
      password: "Secret-123",
      specialtyIds: [],
      allSpecialties: true,
    });
  });

  it("sends the all-specialties flag when updating staff", async () => {
    await updateStaff("s1", { name: "Amal", specialtyIds: [], allSpecialties: true });
    expect(mocks.patch).toHaveBeenCalledWith("/users/staff/s1", {
      name: "Amal",
      specialtyIds: [],
      allSpecialties: true,
    });
  });
});
