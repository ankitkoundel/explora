// Backend/models/PushNotification.js
// One notification written in the admin (feature/notifications, session 1).
// It lands on a section, optionally on one article in it. Sent now or at
// scheduledAt. Counts: targeted (devices it was sent to), accepted (Expo took
// it), failed, delivered (Expo's receipt confirmed hand-over to Google), opened
// (readers who tapped it — one per phone).
const mongoose = require("mongoose");

const PushNotificationSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 65 },
    body: { type: String, required: true, trim: true, maxlength: 240 },
    segment: { type: String, required: true, maxlength: 40 }, // lands on this section
    itemId: { type: String, default: "" }, // optional: this article in it
    itemTitle: { type: String, default: "" }, // shown in the admin history
    // The article's picture, sent with the notification so the phone can start
    // downloading it the moment the notification arrives or is tapped.
    itemImage: { type: String, default: "" },
    status: {
      type: String,
      enum: ["scheduled", "sending", "sent", "failed", "cancelled"],
      default: "scheduled",
    },
    scheduledAt: { type: Date, default: null }, // null = send now
    sentAt: { type: Date, default: null },
    error: { type: String, default: "" },
    counts: {
      targeted: { type: Number, default: 0 },
      accepted: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
      delivered: { type: Number, default: 0 },
      opened: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

PushNotificationSchema.index({ status: 1, scheduledAt: 1 });
PushNotificationSchema.index({ sentAt: -1 });

module.exports =
  mongoose.models.PushNotification || mongoose.model("PushNotification", PushNotificationSchema);
