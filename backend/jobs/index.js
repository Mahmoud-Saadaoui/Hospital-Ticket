const nodeCron = require("node-cron");
const { safeErrorMetadata } = require("../utils/apiError");
const { logger: defaultLogger } = require("../utils/logger");
const { markEligibleNoShow } = require("./noShowJob");
const { sendDueReminders } = require("./reminderJob");
const { retryDueDeliveries, purgeOldDeliveries } = require("./emailRetryJob");
const { runRetention } = require("./retentionJob");

const NO_SHOW_SCHEDULE = "*/15 * * * *";
const REMINDER_SCHEDULE = "0 * * * *";
const EMAIL_RETRY_SCHEDULE = "*/5 * * * *";
const DELIVERY_PURGE_SCHEDULE = "30 3 * * *";
// T44: monthly, on the 1st at 04:00 clinic time.
const RETENTION_SCHEDULE = "0 4 1 * *";

// Background jobs run only on the instance started with RUN_JOBS=true,
// so a multi-instance deployment does not run them twice.
// `timezone` comes from ClinicConfig (server.js reads it before starting jobs).
const startJobs = ({ env = process.env, cron = nodeCron, logger = defaultLogger, timezone } = {}) => {
  if (env.RUN_JOBS !== "true") return [];

  const noShowTask = cron.schedule(
    NO_SHOW_SCHEDULE,
    async () => {
      try {
        const { updated } = await markEligibleNoShow();
        if (updated > 0) logger.info(`no-show job marked ${updated} appointment(s)`);
      } catch (error) {
        logger.error("no-show job failed", { error: safeErrorMetadata(error) });
      }
    },
    { timezone }
  );
  const reminderTask = cron.schedule(
    REMINDER_SCHEDULE,
    async () => {
      try {
        const { claimed, sent, failed } = await sendDueReminders();
        if (claimed > 0) logger.info(`reminder job: ${sent} sent, ${failed} failed`);
      } catch (error) {
        logger.error("reminder job failed", { error: safeErrorMetadata(error) });
      }
    },
    { timezone }
  );
  const emailRetryTask = cron.schedule(
    EMAIL_RETRY_SCHEDULE,
    async () => {
      try {
        const { claimed, sent, failed, skipped } = await retryDueDeliveries();
        if (claimed > 0) {
          logger.info(`email retry job: ${sent} sent, ${failed} failed, ${skipped} skipped`);
        }
      } catch (error) {
        logger.error("email retry job failed", { error: safeErrorMetadata(error) });
      }
    },
    { timezone }
  );
  const deliveryPurgeTask = cron.schedule(
    DELIVERY_PURGE_SCHEDULE,
    async () => {
      try {
        const { deleted } = await purgeOldDeliveries();
        if (deleted > 0) logger.info(`delivery purge job deleted ${deleted} record(s)`);
      } catch (error) {
        logger.error("delivery purge job failed", { error: safeErrorMetadata(error) });
      }
    },
    { timezone }
  );
  const retentionTask = cron.schedule(
    RETENTION_SCHEDULE,
    async () => {
      try {
        const { anonymizedProfiles, failed } = await runRetention({ logger });
        logger.info(`retention job: ${anonymizedProfiles} profile(s) anonymized, ${failed} failed`);
      } catch (error) {
        logger.error("retention job failed", { error: safeErrorMetadata(error) });
      }
    },
    { timezone }
  );
  return [noShowTask, reminderTask, emailRetryTask, deliveryPurgeTask, retentionTask];
};

module.exports = {
  startJobs,
  NO_SHOW_SCHEDULE,
  REMINDER_SCHEDULE,
  EMAIL_RETRY_SCHEDULE,
  DELIVERY_PURGE_SCHEDULE,
  RETENTION_SCHEDULE,
};
