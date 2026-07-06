import { useEffect } from "react";
import SegmentPager from "../components/SegmentPager";
import { log } from "../utils/logger";

export default function TellMeWhyScreen({
  segmentKey = "tell-me-why",
  category,
  focusItemId,
  onConsumeFocus,
}) {
  useEffect(() => {
    log("TellMeWhyScreen", "Render with category", category || "ALL");
  }, [category]);

  return (
    <SegmentPager
      segmentKey={segmentKey}
      category={category}
      focusItemId={focusItemId}
      onConsumeFocus={onConsumeFocus}
    />
  );
}
