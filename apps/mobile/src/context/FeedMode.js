// src/context/FeedMode.js
// What the feed is currently SHOWING, for consumers too deep to reach by props.
//
// Why a context and not a prop: the chain is TabPager -> one of six near-identical
// Screen files -> SegmentPager. Threading one boolean through would mean editing
// eight files to move a single value, and every future feed-level setting would
// repeat the exercise. The six Screen files are passthroughs left over from the
// per-segment duplication (F3) and should not grow new responsibilities.
//
// Keep this SMALL. It holds how the feed is being viewed, not app state at large:
// anything a card or a screen owns belongs where it already lives.
import React, { createContext, useContext, useMemo } from "react";

const FeedModeContext = createContext({ saved: false });

export function FeedModeProvider({ saved, children }) {
  // Memoised so consumers do not re-render on every TabPager render — this sits
  // above the whole pager, so an unstable value here would be expensive.
  const value = useMemo(() => ({ saved: !!saved }), [saved]);
  return <FeedModeContext.Provider value={value}>{children}</FeedModeContext.Provider>;
}

/** Defaults to normal (unsaved) mode, so a consumer outside the provider is safe. */
export function useFeedMode() {
  return useContext(FeedModeContext);
}
