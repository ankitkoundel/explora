const SegmentControl = require("../models/SegmentControl");

const checkSegmentEnabled = (segmentName) => {
  return async (req, res, next) => {
    try {
      const doc = await SegmentControl.findOne({ segment: segmentName });
      console.log(`🔒 Segment check -> ${segmentName}:`, doc?.enabled);

      if (!doc || !doc.enabled) {
        console.log(`⛔ Blocked: ${segmentName} is disabled`);
        return res.status(403).json({ error: `${segmentName} segment is disabled` });
      }
      next();
    } catch (err) {
      console.error("❌ Segment check failed:", err.message);
      res.status(500).json({ error: "Segment access check failed" });
    }
  };
};

module.exports = checkSegmentEnabled;
