// Backend/models/AdSettings.js
// One global document (key "global"): the kill switch and the pacing rules.
// Ads are OFF until the owner switches them on in the admin panel.
// Pacing is enforced ON THE PHONE (no reader identifiers leave the device):
//   - card rule:  first ad after `firstAfter` cards, then at most one every `every`
//   - time rule:  at least `minGapSec` seconds between any two ads, app-wide
//   - same ad:    a reader does not see the same ad again for `sameAdCooldownMin`
//                 minutes (owner, 2026-10-03: "3–4 hours"); other ads may show
// A slot whose rules are not met simply shows no ad.
const mongoose = require("mongoose");

const AdSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "global", unique: true },
    enabled: { type: Boolean, default: false }, // kill switch
    firstAfter: { type: Number, default: 4, min: 1, max: 50 }, // first ad after N cards
    every: { type: Number, default: 8, min: 2, max: 100 }, // then one ad every N cards
    minGapSec: { type: Number, default: 120, min: 0, max: 3600 }, // any two ads, app-wide
    sameAdCooldownMin: { type: Number, default: 180, min: 0, max: 1440 }, // same ad, per phone
  },
  { timestamps: true }
);

AdSettingsSchema.statics.get = async function get() {
  return this.findOneAndUpdate(
    { key: "global" },
    { $setOnInsert: { key: "global" } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
};

module.exports =
  mongoose.models.AdSettings || mongoose.model("AdSettings", AdSettingsSchema);
