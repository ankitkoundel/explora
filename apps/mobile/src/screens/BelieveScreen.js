import { useEffect } from "react";
import SegmentPager from "../components/SegmentPager";
import { log } from "../utils/logger";

export default function BelieveScreen({
  segmentKey = "believe",
  category,
  focusItemId,
  onConsumeFocus,
}) {
  useEffect(() => {
    log("BelieveScreen", "Render with category", category || "ALL");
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
