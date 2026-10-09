// src/components/PushPrompt.js
// Our own notification cards (feature/notifications, session 3): the first
// question before Android's dialog, and the reminder for readers who have
// notifications off. utils/pushStore decides when; the wording comes from the
// admin (Notifications -> Permission prompts). Same look as the admin preview.
import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTheme } from "../theme/ThemeProvider";
import { answerPrompt, subscribePrompt } from "../utils/pushStore";

const TEAL = "#12B5C2";

export default function PushPrompt() {
  const { colors } = useAppTheme();
  const [p, setP] = useState(null); // { kind: "ask" | "reminder", config }

  useEffect(() => subscribePrompt(setP), []);
  if (!p) return null;

  const isAsk = p.kind === "ask";
  const t = isAsk ? p.config.ask : p.config.reminder;
  const buttons = isAsk
    ? [
        { label: t.yes, action: "yes", primary: true },
        { label: t.no, action: "no" },
      ]
    : [
        { label: t.turnOn, action: "turnOn", primary: true },
        { label: t.notNow, action: "notNow" },
        { label: t.later, action: "later" },
      ];
  // Back button / tapping outside = the gentlest answer ("Not now").
  const dismiss = () => answerPrompt(isAsk ? "no" : "notNow");

  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismiss} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={dismiss}>
        <Pressable style={[styles.card, { backgroundColor: colors.surface }]} onPress={() => {}}>
          <Text style={[styles.title, { color: colors.text }]}>{t.title}</Text>
          <Text style={[styles.body, { color: colors.mutedText }]}>{t.body}</Text>
          {buttons.map((b) => (
            <Pressable
              key={b.action}
              onPress={() => answerPrompt(b.action)}
              style={[styles.btn, b.primary ? styles.primary : [styles.secondary, { borderColor: colors.mutedText + "55" }]]}
              accessibilityRole="button"
            >
              <Text style={[styles.btnText, { color: b.primary ? "#fff" : colors.text }]}>{b.label}</Text>
            </Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: { width: "100%", maxWidth: 420, borderRadius: 18, padding: 20 },
  title: { fontSize: 19, fontWeight: "800", marginBottom: 8 },
  body: { fontSize: 15, lineHeight: 22, marginBottom: 18 },
  btn: { borderRadius: 999, paddingVertical: 12, alignItems: "center", marginTop: 8 },
  primary: { backgroundColor: TEAL },
  secondary: { borderWidth: 1 },
  btnText: { fontSize: 15, fontWeight: "700" },
});
