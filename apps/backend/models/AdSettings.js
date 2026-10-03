// Backend/models/AdSettings.js
// One global document (key "global"): the kill switch and the frequency rule.
// Ads are OFF until the owner switches them on in the admin panel.
const mongoose = require("mongoose");

const AdSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "global", unique: true },
    enabled: { type: Boolean, default: false }, // kill switch
    firstAfter: { type: Number, default: 4, min: 1, max: 50 }, // first ad after N cards
    every: { type: Number, default: 8, min: 2, max: 100 }, // then one ad every N cards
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
