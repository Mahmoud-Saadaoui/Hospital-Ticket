const nodeCron = require("node-cron");
const { safeErrorMetadata } = require("../utils/apiError");
const { markEligibleNoShow } = require("./noShowJob");
const { sendDueReminders } = require("./reminderJob");

const NO_SHOW_SCHEDULE = "*/15 * * * *";
const REMINDER_SCHEDULE = "0 * * * *";

// Background jobs run only on the instance started with RUN_JOBS=true,
// so a multi-instance deployment does not run them twice.
// `timezone` comes from ClinicConfig (server.js reads it before starting jobs).
const startJobs = ({ env = process.env, cron = nodeCron, logger = console, timezone } = {}) => {
  if (env.RUN_JOBS !== "true") return [];

  const noShowTask = cron.schedule(
    NO_SHOW_SCHEDULE,
    async () => {
      try {
        const { updated } = await markEligibleNoShow();
        if (updated > 0) logger.log(`no-show job marked ${updated} appointment(s)`);
      } catch (error) {
        logger.error("no-show job failed", safeErrorMetadata(error));
      }
    },
    { timezone }
  );
  const reminderTask = cron.schedule(
    REMINDER_SCHEDULE,
    async () => {
      try {
        const { claimed, sent, failed } = await sendDueReminders();
        if (claimed > 0) logger.log(`reminder job: ${sent} sent, ${failed} failed`);
      } catch (error) {
        logger.error("reminder job failed", safeErrorMetadata(error));
      }
    },
    { timezone }
  );
  return [noShowTask, reminderTask];
};

module.exports = { startJobs, NO_SHOW_SCHEDULE, REMINDER_SCHEDULE };
