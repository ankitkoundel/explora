// Backend/models/PushDevice.js
// A phone that allowed QuickRead notifications (feature/notifications,
// session 1). Anonymous: only the Expo push token — no name, number, account
// or advertising id. A device is switched off (enabled: false) when the reader
// turns notifications off in the app, or when Expo reports the token is no
// longer registered (app uninstalled / notifications blocked).
const mongoose = require("mongoose");

const PushDeviceSchema = new mongoose.Schema(
  {
    token: { type: String, required: true, unique: true, maxlength: 200 },
    platform: { type: String, enum: ["android", "ios"], default: "android" },
    appVersion: { type: String, default: "", maxlength: 40 },
    enabled: { type: Boolean, default: true },
    disabledReason: { type: String, default: "" }, // "app" | "DeviceNotRegistered" | …
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

PushDeviceSchema.index({ enabled: 1 });

module.exports = mongoose.models.PushDevice || mongoose.model("PushDevice", PushDeviceSchema);
