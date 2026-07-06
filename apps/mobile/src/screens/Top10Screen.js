import { useEffect } from "react";
import SegmentPager from "../components/SegmentPager";
import { log } from "../utils/logger";

export default function Top10Screen({
  segmentKey = "top10",
  category,
  focusItemId,
  onConsumeFocus,
}) {
  useEffect(() => {
    log("Top10Screen", "Render with category", category || "ALL");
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
