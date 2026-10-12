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
//    Both directions survive a server that is asleep or a phone that is
//    offline (fix/push-register-retry, owner test 2026-10-12: the phone was
//    switched on while Render was asleep, the call was lost and the phone
//    was never counted):
//      - a failed registration marks the server copy as "not confirmed"
//        (tokenAt = 0), retries after 1 minute and again after 5 minutes,
//        and retries at every app open until it succeeds;
//      - a failed unregistration is remembered (unregisterToken) and retried
//        at every app open, so a reader who switched off never keeps getting
//        notifications because the server missed the first call;
//      - a registration always waits for a "forget me" call still on its way
//        (owner test 2026-10-12: off then on sent both calls in the same
//        second; against a slow-waking server they could land in the wrong
//        order and the server would forget a phone whose switch is on).
//
// 3. TAPS — a tapped notification (app open, in the background, or started
//    by the tap) is reported once (open count) and handed to TabPager as an
//    "open" intent { segment, itemId } — see subscribeOpen.
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Image as ExpoImage } from "expo-image";
import * as Notifications from "expo-notifications";
import { AppState, Linking, Platform } from "react-native";
import { getPushConfig, registerPush, reportPushOpened, unregisterPush } from "../api/v1";
import { log, warn } from "./logger";

const STATE_KEY = "push:v1:state";
const CONFIG_KEY = "push:v1:config";
const DAY = 24 * 3600 * 1000;
const TOKEN_REFRESH_MS = 7 * DAY;
// In-session retries after a failed registration. A sleeping free Render
// server needs about a minute to wake, so the first retry waits 1 minute.
const RETRY_DELAYS_MS = [60 * 1000, 5 * 60 * 1000];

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
// tokenAt:          when the server last CONFIRMED this token; 0 = not
//                   confirmed, so the next check sends it again.
// unregisterToken:  a token the server still has to be told to forget
//                   (the unregister call failed); "" = nothing pending.
let state = {
  firstOpenAt: 0,
  swipes: 0,
  status: "new",
  nextAskAt: 0,
  token: "",
  tokenAt: 0,
  unregisterToken: "",
};
let config = DEFAULT_CONFIG;
let started = false;
let prompt = null; // "ask" | "reminder" | null
let saveTimer = null;
const promptListeners = new Set();
const openListeners = new Set();
let pendingOpen = null; // an open that arrived before TabPager subscribed
// Taps already acted on. Kept on the phone: Android hands back the LAST tapped
// notification every time the app starts, so an in-memory list re-ran old taps
// after each restart and sent the reader to stale places (owner test
// 2026-10-10: "random sections and articles").
const HANDLED_KEY = "push:v1:handled";
let handled = [];
let handledReady = null;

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
// One registration at a time: "Allow" and the app returning to the foreground
// right after Android's dialog both ask for one (owner test 2026-10-10 showed
// two identical calls in the same second).
let registering = null;
let retryTimer = null;
let retryCount = 0;

function register(force = false) {
  if (!registering) registering = doRegister(force).finally(() => (registering = null));
  return registering;
}
function clearRetry() {
  clearTimeout(retryTimer);
  retryTimer = null;
  retryCount = 0;
}
function scheduleRetry() {
  if (retryTimer || retryCount >= RETRY_DELAYS_MS.length) return;
  const delay = RETRY_DELAYS_MS[retryCount];
  retryCount += 1;
  log("Push", "registration retry scheduled", { inSeconds: Math.round(delay / 1000) });
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (state.status === "allowed") register(false);
  }, delay);
}
async function doRegister(force) {
  // A "forget me" call still on its way must land first, or it could arrive
  // after this registration and undo it.
  if (unregistering) await unregistering.catch(() => {});
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
    if (!token) throw new Error("no token");
    if (force || token !== state.token || Date.now() - state.tokenAt > TOKEN_REFRESH_MS) {
      await registerPush({
        token,
        platform: Platform.OS === "ios" ? "ios" : "android",
        appVersion: Constants?.expoConfig?.version || "",
      });
      // Registered again: any forget-me call still pending is out of date.
      setState({ token, tokenAt: Date.now(), unregisterToken: "" });
      log("Push", "registered");
    }
    clearRetry();
    return true;
  } catch (e) {
    // Not confirmed by the server: the next check (retry timer or app open)
    // must send it again, even though the token itself has not changed.
    setState({ tokenAt: 0 });
    warn("Push", "registration failed — will retry", e?.message);
    scheduleRetry();
    return false;
  }
}

/** Tell the server to forget this phone. Remembered and retried if it fails. */
let unregistering = null; // the "forget me" call on its way, if any
function sendUnregister(reason) {
  if (unregistering) return unregistering;
  const token = state.unregisterToken || state.token;
  if (!token) return Promise.resolve();
  clearRetry(); // a registration retry must not undo this
  setState({ tokenAt: 0, unregisterToken: token });
  unregistering = (async () => {
    try {
      await unregisterPush({ token });
      // Only clear it if no registration has replaced it meanwhile.
      if (state.unregisterToken === token) setState({ unregisterToken: "" });
      log("Push", "unregistered", { reason });
    } catch (e) {
      warn("Push", "unregister failed — will retry next launch", e?.message);
    }
  })().finally(() => (unregistering = null));
  return unregistering;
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
    // Switched off in the phone's settings. Tell the backend too, so the
    // admin's "phones that will receive" stops counting this phone (owner test
    // 2026-10-10: it still said 1 phone). Android does not tell the app at the
    // moment it happens — only here, the next time the app is opened.
    // The reader chose this in the phone's settings just now — do not greet
    // them with "Notifications are off" the moment they come back (owner test
    // 2026-10-10); the reminder waits the usual "Not now" interval.
    setState({ status: "blocked", nextAskAt: Date.now() + config.notNowDays * DAY });
    sendUnregister("blocked in phone settings");
  } else if (state.status === "blocked" && p.granted) {
    setState({ status: "allowed" }); // switched back on in phone settings
    await register(true);
  }
  if (state.status === "allowed") {
    retryCount = 0; // a fresh open earns a fresh set of in-session retries
    register(false);
  } else if (state.unregisterToken) {
    sendUnregister("retry of an earlier failed call"); // server missed it before
  }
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
  log("Push", "switched off in the app", { hasToken: !!state.token });
  await sendUnregister("switched off in the app");
  return false;
}

/* -------------------------------- taps --------------------------------- */
async function loadHandled() {
  if (!handledReady) handledReady = loadJson(HANDLED_KEY).then((v) => (handled = Array.isArray(v) ? v : []));
  return handledReady;
}
async function handleResponse(response) {
  const req = response?.notification?.request;
  if (!req) return;
  await loadHandled();
  const id = String(req.identifier || "");
  if (!id || handled.includes(id)) return;
  handled = [...handled, id].slice(-50);
  AsyncStorage.setItem(HANDLED_KEY, JSON.stringify(handled)).catch(() => {});
  // No age limit: a notification can sit in the shade for hours and still be
  // the tap that opens the app. Replays are prevented by the remembered ids
  // above and by clearing Android's "last tap" once read.
  const data = req.content?.data || {};
  prefetchImage(data.image); // start the picture download before anything else
  if (data.notificationId && state.token) {
    reportPushOpened({ notificationId: String(data.notificationId), token: state.token }).catch(() => {});
  }
  if (data.segment) {
    log("Push", "opened", { segment: data.segment, itemId: data.itemId || "" });
    emitOpen({ segment: String(data.segment), itemId: data.itemId ? String(data.itemId) : "" });
  }
}

// The article's picture travels in the notification (backend: data.image).
function prefetchImage(url) {
  if (typeof url === "string" && url.startsWith("https://")) ExpoImage.prefetch(url).catch(() => {});
}

let tapListening = false;
function listenForTaps() {
  if (tapListening) return;
  tapListening = true;
  Notifications.addNotificationResponseReceivedListener((r) => handleResponse(r));
  // Arrived while the app is open or alive in the background: pre-load its
  // picture now, so a tap lands on a card that is already drawn.
  Notifications.addNotificationReceivedListener((n) => prefetchImage(n?.request?.content?.data?.image));
}

/**
 * Call as early as possible (TabPager mount, before sections load): if the
 * app was started by tapping a notification, the landing intent is known —
 * and its picture downloading — while the rest of the app is still starting,
 * instead of after (owner test 2026-10-10: 3–4 s, search page first).
 */
export async function readLaunchTap() {
  listenForTaps();
  try {
    const last = await Notifications.getLastNotificationResponseAsync();
    if (last) await handleResponse(last);
    if (Notifications.clearLastNotificationResponseAsync) Notifications.clearLastNotificationResponseAsync().catch(() => {});
  } catch {}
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
  listenForTaps();

  const [saved, savedConfig] = await Promise.all([loadJson(STATE_KEY), loadJson(CONFIG_KEY)]);
  if (saved) state = { ...state, ...saved };
  if (savedConfig) config = { ...DEFAULT_CONFIG, ...savedConfig };
  if (!state.firstOpenAt) setState({ firstOpenAt: Date.now() });

  // Started by tapping a notification? (normally already read by readLaunchTap)
  await readLaunchTap();

  await refreshConfig();
  await checkAtOpen();
  AppState.addEventListener("change", (s) => {
    if (s === "active") checkAtOpen().catch(() => {});
  });
}
