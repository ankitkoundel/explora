import { useEffect } from "react";
import SegmentPager from "../components/SegmentPager";
import { log } from "../utils/logger";

export default function MovieMinuteScreen({
  segmentKey = "movie-minute",
  category,
  focusItemId,
  onConsumeFocus,
}) {
  useEffect(() => {
    log("MovieMinuteScreen", "Render with category", category || "ALL");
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
