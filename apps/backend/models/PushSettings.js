// Backend/models/PushSettings.js
// One global document (key "global"): when the app asks for permission and
// the wording of its two cards — editable in the admin (owner decisions,
// 2026-10-08). The phone enforces the timing; nothing identifying is sent.
//
// Flow (owner's specification):
//   1. Not asked yet  — ask after `askAfterHours` with the app OR
//                       `askAfterSwipes` cards swiped, whichever comes first.
//   2. Our card ("ask") first; only "Yes" brings up Android's own dialog.
//   3. "Not now"      — ask again after `notNowDays`.
//   4. Blocked in Android (or turned off later in phone settings) — the
//      "reminder" card, whose Turn on opens the phone's notification settings.
//      "Not now" = `notNowDays`; "Ask me in a few months" = a random day
//      between `laterMinDays` and `laterMaxDays`.
//   5. Allowed        — never asked again.
const mongoose = require("mongoose");

const PROMISE = "Only the big ones, never the noise.";

const PushSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "global", unique: true },
    askAfterHours: { type: Number, default: 24, min: 0, max: 24 * 30 },
    askAfterSwipes: { type: Number, default: 50, min: 0, max: 1000 },
    notNowDays: { type: Number, default: 7, min: 1, max: 90 },
    laterMinDays: { type: Number, default: 90, min: 7, max: 365 },
    laterMaxDays: { type: Number, default: 180, min: 7, max: 365 },
    ask: {
      title: { type: String, default: "Get breaking news first? 🐒", maxlength: 80 },
      body: {
        type: String,
        default: `Allow notifications and we'll tell you when a big story breaks. ${PROMISE}`,
        maxlength: 240,
      },
      yes: { type: String, default: "Yes, notify me", maxlength: 30 },
      no: { type: String, default: "Not now", maxlength: 30 },
    },
    reminder: {
      title: { type: String, default: "Notifications are off 🐒", maxlength: 80 },
      body: {
        type: String,
        default: `Turn them on and we'll tell you when a big story breaks. ${PROMISE}`,
        maxlength: 240,
      },
      turnOn: { type: String, default: "Turn on", maxlength: 30 },
      notNow: { type: String, default: "Not now", maxlength: 30 },
      later: { type: String, default: "Ask me in a few months", maxlength: 40 },
    },
  },
  { timestamps: true }
);

PushSettingsSchema.statics.get = async function get() {
  return this.findOneAndUpdate(
    { key: "global" },
    { $setOnInsert: { key: "global" } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
};

module.exports = mongoose.models.PushSettings || mongoose.model("PushSettings", PushSettingsSchema);
