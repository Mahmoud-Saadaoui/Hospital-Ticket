const mongoose = require("mongoose");
const NotificationDelivery = require("../models/NotificationDelivery");
const {
  RETRYABLE_TYPES,
  isRetryableType,
  notificationService,
} = require("./notifications/notificationService");

const PAGE_LIMIT_DEFAULT = 20;
const PAGE_LIMIT_MAX = 100;

// A final failure: failed, and no automatic retry left.
const FINAL_FAILURE = { status: "failed", nextAttemptAt: null };

const deliveryError = (code, message) => Object.assign(new Error(message), { code });

const parsePositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

// Keeps the first character and the domain: "a***@example.com".
const maskEmail = (email) => {
  const [local = "", domain = ""] = String(email || "").split("@");
  if (!domain) return "***";
  return `${local.slice(0, 1)}***@${domain}`;
};

const toItem = (delivery) => {
  const appointment = delivery.appointmentId?._id ? delivery.appointmentId : null;
  return {
    _id: delivery._id,
    type: delivery.type,
    recipient: maskEmail(delivery.recipientEmail),
    locale: delivery.locale,
    attempts: delivery.attempts,
    lastErrorCode: delivery.lastErrorCode,
    createdAt: delivery.createdAt,
    lastAttemptAt: delivery.updatedAt,
    appointment: appointment
      ? {
          _id: appointment._id,
          barcodeToken: appointment.barcodeToken,
          appointmentDate: appointment.appointmentDateUtc,
          status: appointment.status,
        }
      : null,
    resendable: Boolean(appointment) && isRetryableType(delivery.type),
  };
};

const listFailedDeliveries = async ({ page, limit } = {}) => {
  const currentPage = parsePositiveInt(page, 1);
  const pageLimit = Math.min(parsePositiveInt(limit, PAGE_LIMIT_DEFAULT), PAGE_LIMIT_MAX);
  const [deliveries, total] = await Promise.all([
    NotificationDelivery.find(FINAL_FAILURE)
      .sort({ updatedAt: -1, _id: -1 })
      .skip((currentPage - 1) * pageLimit)
      .limit(pageLimit)
      .select("type recipientEmail locale attempts lastErrorCode createdAt updatedAt appointmentId")
      .populate("appointmentId", "barcodeToken appointmentDateUtc status")
      .lean(),
    NotificationDelivery.countDocuments(FINAL_FAILURE),
  ]);
  return {
    items: deliveries.map(toItem),
    pagination: {
      page: currentPage,
      limit: pageLimit,
      total,
      pages: Math.ceil(total / pageLimit),
    },
  };
};

// Admin resend of one final failure: claimed atomically, sent once, and left
// as a final failure again if it fails (no new automatic retries).
const resendDelivery = async (id, { notifications = notificationService } = {}) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw deliveryError("NOTIFICATION_NOT_FOUND", "Notification not found");
  }
  const delivery = await NotificationDelivery.findOneAndUpdate(
    { _id: id, ...FINAL_FAILURE, type: { $in: RETRYABLE_TYPES }, appointmentId: { $ne: null } },
    { $set: { status: "pending" }, $inc: { attempts: 1 } },
    { returnDocument: "after" }
  ).lean();
  if (!delivery) {
    const exists = await NotificationDelivery.exists({ _id: id });
    throw exists
      ? deliveryError("NOTIFICATION_NOT_RESENDABLE", "Notification cannot be resent")
      : deliveryError("NOTIFICATION_NOT_FOUND", "Notification not found");
  }
  const outcome = await notifications.retryDelivery(delivery, { autoRetry: false });
  if (outcome.status === "skipped") {
    throw deliveryError("NOTIFICATION_NOT_RESENDABLE", "Notification is no longer needed");
  }
  if (outcome.status !== "sent") {
    throw deliveryError("EMAIL_SEND_FAILED", "Email delivery failed");
  }
  return { status: "sent", deliveryId: delivery._id };
};

module.exports = { listFailedDeliveries, maskEmail, resendDelivery };
