import { useEffect } from "react";
import SegmentPager from "../components/SegmentPager";
import { log } from "../utils/logger";

export default function ReadBitesScreen({
  segmentKey = "read-bites",
  category,
  focusItemId,
  onConsumeFocus,
}) {
  useEffect(() => {
    log("ReadBitesScreen", "Render with category", category || "ALL");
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
