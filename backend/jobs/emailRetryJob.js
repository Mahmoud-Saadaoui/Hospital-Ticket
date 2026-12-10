const NotificationDelivery = require("../models/NotificationDelivery");
const { notificationService } = require("../services/notifications/notificationService");

const RETRY_BATCH_LIMIT = 50;
const RETENTION_MONTHS = 12;

// T40: resends every failed delivery whose nextAttemptAt is due. Each row is
// claimed atomically (status failed -> pending, attempts + 1) before sending,
// so overlapping runs never send the same row twice.
const retryDueDeliveries = async ({
  now = new Date(),
  notifications = notificationService,
  limit = RETRY_BATCH_LIMIT,
} = {}) => {
  const due = await NotificationDelivery.find({
    status: "failed",
    nextAttemptAt: { $ne: null, $lte: now },
  })
    .sort({ nextAttemptAt: 1 })
    .limit(limit)
    .select("_id");

  const result = { claimed: 0, sent: 0, failed: 0, skipped: 0 };
  for (const { _id } of due) {
    const delivery = await NotificationDelivery.findOneAndUpdate(
      { _id, status: "failed", nextAttemptAt: { $ne: null, $lte: now } },
      { $set: { status: "pending", nextAttemptAt: null }, $inc: { attempts: 1 } },
      { returnDocument: "after" }
    ).lean();
    if (!delivery) continue;
    result.claimed += 1;
    const outcome = await notifications.retryDelivery(delivery);
    if (outcome?.status === "sent") result.sent += 1;
    else if (outcome?.status === "skipped") result.skipped += 1;
    else result.failed += 1;
  }
  return result;
};

// T40: delivery records are kept 12 months, then deleted.
const retentionCutoff = (now) => {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - RETENTION_MONTHS);
  return cutoff;
};

const purgeOldDeliveries = async ({ now = new Date() } = {}) => {
  const { deletedCount } = await NotificationDelivery.deleteMany({
    createdAt: { $lt: retentionCutoff(now) },
  });
  return { deleted: deletedCount };
};

module.exports = {
  retryDueDeliveries,
  purgeOldDeliveries,
  retentionCutoff,
  RETENTION_MONTHS,
};
