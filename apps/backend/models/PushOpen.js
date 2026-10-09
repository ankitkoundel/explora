// Backend/models/PushOpen.js
// "This phone opened this notification" — one row per (notification, token),
// so a reader tapping twice counts once.
const mongoose = require("mongoose");

const PushOpenSchema = new mongoose.Schema({
  notification: { type: mongoose.Schema.Types.ObjectId, ref: "PushNotification", required: true },
  token: { type: String, required: true },
  at: { type: Date, default: Date.now },
});

PushOpenSchema.index({ notification: 1, token: 1 }, { unique: true });

module.exports = mongoose.models.PushOpen || mongoose.model("PushOpen", PushOpenSchema);
