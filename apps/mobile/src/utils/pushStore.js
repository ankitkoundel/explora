// src/utils/pushStore.js
// Push notifications on the phone (feature/notifications, session 3). A module
// store like adStore/activeSegment: no React context, nothing re-renders while
// the reader swipes. It owns:
//
// 1. PERMISSION FLOW — the owner's chronology (PLAN.md, 2026-10-08):
//      1. installed: nothing can be sent yet
//      2. after `askAfterHours` with the app OR `askAfterSwipes` swipes,
//         whichever first: OUR card ("ask"); shown between swipes or at open
//      3. "Yes" -> Android's own dialog (Android 13+; older phones have no
//         dialog, "Yes" is their consent)
//      4. "Allow" -> anonymous Expo push token sent to the backend
//      5. every notification reaches the phone; a tap lands where chosen
//    "Not now" on our card -> asked again after `notNowDays`.
//    Blocked (Android "Don't allow", or switched off later in phone settings)
//    -> the REMINDER card, at app open only: "Turn on" (Android's dialog again
//    while Android still allows it, otherwise the phone's settings), "Not now"
//    (`notNowDays`), "Ask me in a few months" (random laterMin–laterMax days).
//    Turned off in the app's profile sheet -> never asked; the switch turns
//    them back on. Timing and wording come from GET /api/v1/push/config.
//
// 2. REGISTRATION — the token is sent after consent and refreshed weekly (or
//    when it changes); the switch in the profile sheet unregisters it.
//
// 3. TAPS — a tapped notification (app open, in the background, or started
//    by the tap) is reported once (open count) and handed to TabPager as an
//    "open" intent { segment, itemId } — see subscribeOpen.
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { AppState, Linking, Platform } from "react-native";
import { getPushConfig, registerPush, reportPushOpened, unregisterPush } from "../api/v1";
import { log, warn } from "./logger";

const STATE_KEY = "push:v1:state";
const CONFIG_KEY = "push:v1:config";
const DAY = 24 * 3600 * 1000;
const TOKEN_REFRESH_MS = 7 * DAY;

const DEFAULT_CONFIG = {
  askAfterHours: 24,
  askAfterSwipes: 50,
  notNowDays: 7,
  laterMinDays: 90,
  laterMaxDays: 180,
  ask: {
    title: "Get breaking news first? 🐒",
    body: "Allow notifications and we'll tell you when a big story breaks. Only the big ones, never the noise.",
    yes: "Yes, notify me",
    no: "Not now",
  },
  reminder: {
    title: "Notifications are off 🐒",
    body: "Turn them on and we'll tell you when a big story breaks. Only the big ones, never the noise.",
    turnOn: "Turn on",
    notNow: "Not now",
    later: "Ask me in a few months",
  },
};

// status: "new"      never asked
//         "notNow"   said Not now to our card       -> ask again at nextAskAt
//         "blocked"  Android says no                -> reminder at nextAskAt
//         "allowed"  registered
//         "off"      switched off in the app        -> never asked
let state = { firstOpenAt: 0, swipes: 0, status: "new", nextAskAt: 0, token: "", tokenAt: 0 };
let config = DEFAULT_CONFIG;
let started = false;
let prompt = null; // "ask" | "reminder" | null
let saveTimer = null;
const promptListeners = new Set();
const openListeners = new Set();
let pendingOpen = null; // an open that arrived before TabPager subscribed
const handledResponses = new Set();

/* ------------------------------ helpers -------------------------------- */
const save = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => AsyncStorage.setItem(STATE_KEY, JSON.stringify(state)).catch(() => {}), 400);
};
const setState = (patch) => {
  state = { ...state, ...patch };
  save();
};
async function loadJson(key) {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function emitPrompt() {
  promptListeners.forEach((fn) => {
    try { fn(prompt ? { kind: prompt, config } : null); } catch {}
  });
}
function emitOpen(intent) {
  if (!openListeners.size) {
    pendingOpen = intent;
    return;
  }
  openListeners.forEach((fn) => {
    try { fn(intent); } catch {}
  });
}
const projectId = () =>
  Constants?.expoConfig?.extra?.eas?.projectId || Constants?.easConfig?.projectId || undefined;

async function permission() {
  try {
    return await Notifications.getPermissionsAsync(); // { granted, status, canAskAgain }
  } catch {
    return { granted: false, status: "undetermined", canAskAgain: true };
  }
}

/* ---------------------------- registration ----------------------------- */
async function register(force = false) {
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
    if (!token) return false;
    if (force || token !== state.token || Date.now() - state.tokenAt > TOKEN_REFRESH_MS) {
      await registerPush({
        token,
        platform: Platform.OS === "ios" ? "ios" : "android",
        appVersion: Constants?.expoConfig?.version || "",
      });
      setState({ token, tokenAt: Date.now() });
      log("Push", "registered");
    }
    return true;
  } catch (e) {
    warn("Push", "registration failed — will retry next launch", e?.message);
    return false;
  }
}

/* ------------------------------- prompts ------------------------------- */
function dueAsk(now) {
  if (state.status === "new") {
    return (
      now - state.firstOpenAt >= config.askAfterHours * 3600 * 1000 || state.swipes >= config.askAfterSwipes
    );
  }
  return state.status === "notNow" && now >= state.nextAskAt;
}
const dueReminder = (now) => state.status === "blocked" && now >= state.nextAskAt;

function show(kind) {
  if (prompt) return;
  prompt = kind;
  log("Push", "prompt", { kind });
  emitPrompt();
}
function hide() {
  prompt = null;
  emitPrompt();
}

/** At app open (and back from the background): either card may be due. */
async function checkAtOpen() {
  // Notice permission changes made outside the app (phone settings).
  const p = await permission();
  if (state.status === "allowed" && !p.granted) {
    setState({ status: "blocked", nextAskAt: Date.now() }); // switched off in phone settings
  } else if (state.status === "blocked" && p.granted) {
    setState({ status: "allowed" }); // switched back on in phone settings
    await register(true);
  }
  if (state.status === "allowed") register(false);
  const now = Date.now();
  if (dueReminder(now)) show("reminder");
  else if (dueAsk(now)) show("ask");
}

/** The reader swiped onto a card. The first question may fall due mid-session. */
export function noteSwipe() {
  if (!started) return;
  state.swipes += 1;
  save();
  if (!prompt && dueAsk(Date.now())) show("ask");
}

export function subscribePrompt(fn) {
  promptListeners.add(fn);
  try { fn(prompt ? { kind: prompt, config } : null); } catch {}
  return () => promptListeners.delete(fn);
}

/** Buttons on our cards. */
export async function answerPrompt(action) {
  const now = Date.now();
  const kind = prompt;
  hide();
  if (kind === "ask" && action === "yes") {
    let p = await permission();
    if (!p.granted) {
      try {
        p = await Notifications.requestPermissionsAsync();
      } catch {}
    }
    if (p.granted) {
      setState({ status: "allowed" });
      await register(true);
    } else {
      setState({ status: "blocked", nextAskAt: now + config.notNowDays * DAY });
    }
  } else if (kind === "ask") {
    setState({ status: "notNow", nextAskAt: now + config.notNowDays * DAY });
  } else if (kind === "reminder" && action === "turnOn") {
    await turnOn();
  } else if (kind === "reminder" && action === "later") {
    const span = Math.max(0, config.laterMaxDays - config.laterMinDays);
    const days = config.laterMinDays + Math.round(Math.random() * span);
    setState({ status: "blocked", nextAskAt: now + days * DAY });
  } else if (kind === "reminder") {
    setState({ status: "blocked", nextAskAt: now + config.notNowDays * DAY });
  }
  log("Push", "answer", { kind, action, status: state.status });
}

// Android's dialog while it still may be shown, otherwise the phone's settings
// (QuickRead -> Notifications). The result is picked up when the reader comes
// back (checkAtOpen on "active").
async function turnOn() {
  let p = await permission();
  if (!p.granted && p.canAskAgain) {
    try {
      p = await Notifications.requestPermissionsAsync();
    } catch {}
  }
  if (p.granted) {
    setState({ status: "allowed" });
    await register(true);
    return true;
  }
  setState({ status: "blocked", nextAskAt: Date.now() + config.notNowDays * DAY });
  Linking.openSettings().catch(() => {});
  return false;
}

/* --------------------------- profile switch ---------------------------- */
export const isPushOn = () => state.status === "allowed";

/** The profile sheet's Notifications switch. Returns the new on/off state. */
export async function setPushEnabled(on) {
  if (on) return turnOn();
  setState({ status: "off" });
  if (state.token) unregisterPush({ token: state.token }).catch(() => {});
  log("Push", "switched off in the app");
  return false;
}

/* -------------------------------- taps --------------------------------- */
function handleResponse(response) {
  const req = response?.notification?.request;
  if (!req || handledResponses.has(req.identifier)) return;
  handledResponses.add(req.identifier);
  const data = req.content?.data || {};
  if (data.notificationId && state.token) {
    reportPushOpened({ notificationId: String(data.notificationId), token: state.token }).catch(() => {});
  }
  if (data.segment) {
    log("Push", "opened", { segment: data.segment, itemId: data.itemId || "" });
    emitOpen({ segment: String(data.segment), itemId: data.itemId ? String(data.itemId) : "" });
  }
}

/** TabPager: where a tapped notification should take the reader. */
export function subscribeOpen(fn) {
  openListeners.add(fn);
  if (pendingOpen) {
    const p = pendingOpen;
    pendingOpen = null;
    setTimeout(() => fn(p), 0);
  }
  return () => openListeners.delete(fn);
}

/* -------------------------------- start -------------------------------- */
async function refreshConfig() {
  try {
    const c = await getPushConfig();
    config = { ...DEFAULT_CONFIG, ...c, ask: { ...DEFAULT_CONFIG.ask, ...(c?.ask || {}) }, reminder: { ...DEFAULT_CONFIG.reminder, ...(c?.reminder || {}) } };
    AsyncStorage.setItem(CONFIG_KEY, JSON.stringify(config)).catch(() => {});
  } catch (e) {
    warn("Push", "config refresh failed — keeping the saved copy", e?.message);
  }
}

/** Call once after boot (TabPager). Never blocks startup. */
export async function startPush() {
  if (started) return;
  started = true;
  Notifications.setNotificationHandler({
    // While the app is open, still show the notification as a banner.
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === "android") {
    Notifications.setNotificationChannelAsync("news", {
      name: "Top stories",
      importance: Notifications.AndroidImportance.HIGH,
    }).catch(() => {});
  }
  Notifications.addNotificationResponseReceivedListener(handleResponse);

  const [saved, savedConfig] = await Promise.all([loadJson(STATE_KEY), loadJson(CONFIG_KEY)]);
  if (saved) state = { ...state, ...saved };
  if (savedConfig) config = { ...DEFAULT_CONFIG, ...savedConfig };
  if (!state.firstOpenAt) setState({ firstOpenAt: Date.now() });

  // Started by tapping a notification?
  try {
    const last = await Notifications.getLastNotificationResponseAsync();
    if (last) handleResponse(last);
  } catch {}

  await refreshConfig();
  await checkAtOpen();
  AppState.addEventListener("change", (s) => {
    if (s === "active") checkAtOpen().catch(() => {});
  });
}
