import { useEffect } from "react";
import SegmentPager from "../components/SegmentPager";
import { log } from "../utils/logger";

export default function NewsScreen({
  segmentKey = "news",
  category,
  focusItemId,
  onConsumeFocus,
}) {
  useEffect(() => {
    log("NewsScreen", "Render with category", category || "ALL");
  }, [category]);

  return (
    <SegmentPager
      segmentKey={segmentKey}
      baseParams={{ sort: "recent" }}
      category={category}
      focusItemId={focusItemId}
      onConsumeFocus={onConsumeFocus}
    />
  );
}
