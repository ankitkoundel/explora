// src/hooks/useScrollProbe.js
import { useCallback, useRef } from "react";
import { log } from "../utils/logger";

export default function useScrollProbe(name, getIndex) {
  const t0 = useRef(0);

  const onScrollBeginDrag = useCallback((e) => {
    t0.current = Date.now();
    log(name, "beginDrag", {
      y: e?.nativeEvent?.contentOffset?.y ?? 0,
      ts: t0.current,
    });
  }, [name]);

  const onScrollEndDrag = useCallback((e) => {
    log(name, "endDrag", {
      y: e?.nativeEvent?.contentOffset?.y ?? 0,
      dt: Date.now() - t0.current,
    });
  }, [name]);

  const onMomentumScrollEnd = useCallback((e) => {
    const y = e?.nativeEvent?.contentOffset?.y ?? 0;
    const idx = typeof getIndex === "function" ? getIndex(y) : undefined;
    log(name, "momentumEnd", { y, idx, dt: Date.now() - t0.current });
  }, [name, getIndex]);

  return { onScrollBeginDrag, onScrollEndDrag, onMomentumScrollEnd };
}
