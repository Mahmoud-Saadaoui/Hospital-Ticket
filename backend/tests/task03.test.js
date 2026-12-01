const cleanupAppointments = require("../config/cronJobs");

describe("TASK-03 appointment cleanup", () => {
  it("does not register or execute a destructive cleanup job", () => {
    expect(cleanupAppointments()).toEqual({
      enabled: false,
      writesPerformed: 0,
    });
  });
});
