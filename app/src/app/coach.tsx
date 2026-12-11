import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Alert, Animated, Easing, FlatList, KeyboardAvoidingView, Platform, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Backdrop, Button, Card, Chips, FadeIn, T, Tap } from "@/components/ui";
import { api, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { openUrl, PRIVACY_URL } from "@/lib/legal";
import { localDate } from "@/lib/date";
import { haptic } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { colors } from "@/lib/theme";

/** Three dots that bounce while the coach is writing. */
function Typing() {
  const reduced = useReducedMotion();
  const dots = useState(() => [0, 1, 2].map(() => new Animated.Value(0)))[0];
  useEffect(() => {
    if (reduced) return;
    const loops = dots.map((d, i) => Animated.loop(Animated.sequence([
      Animated.delay(i * 140),
      Animated.timing(d, { toValue: 1, duration: 300, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(d, { toValue: 0, duration: 300, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      Animated.delay((2 - i) * 140),
    ])));
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [dots, reduced]);
  return (
    <View accessibilityLabel="Coach is typing" style={{ alignSelf: "flex-start", flexDirection: "row", gap: 5, padding: 14, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, marginTop: 4 }}>
      {dots.map((d, i) => (
        <Animated.View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.muted, transform: [{ translateY: d.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }] }} />
      ))}
    </View>
  );
}

interface Msg { _id: string; role: "user" | "assistant"; content: string }

const STARTERS = [
  "How much protein should I eat?",
  "Veg dinner ideas to hit my protein",
  "Why is my bench stuck?",
  "Should I train today?",
  "Am I losing weight at a good rate?",
  "What should I eat for the rest of today?",
  "Plan my next workout",
];

export default function Coach() {
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [provider, setProvider] = useState<string>("");
  const [sharedWith, setSharedWith] = useState("");
  const [sharesForTraining, setSharesForTraining] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const list = useRef<FlatList<Msg>>(null);
  const { user, setUser } = useAuth();
  const [consenting, setConsenting] = useState(false);
  const needsConsent = provider !== "" && provider !== "mock" && !user?.aiConsent;

  async function setConsent(consent: boolean) {
    setConsenting(true);
    try {
      const r = await api<{ user: User }>("PUT", "/me/ai-consent", { consent });
      setUser(r.user);
    } catch (e) {
      Alert.alert("Couldn't save", (e as Error).message);
    } finally {
      setConsenting(false);
    }
  }

  useEffect(() => {
    api<{ messages: Msg[]; provider: string; sharedWith?: string; sharesForTraining?: boolean }>("GET", "/coach/messages")
      .then((r) => { setMessages(r.messages); setProvider(r.provider); setSharedWith(r.sharedWith ?? ""); setSharesForTraining(Boolean(r.sharesForTraining)); })
      .catch(() => {});
  }, []);

  async function send(message: string) {
    const m = message.trim();
    if (!m || sending) return;
    haptic.tap();
    setText("");
    setSending(true);
    setMessages((prev) => [...prev, { _id: `tmp-${Date.now()}`, role: "user", content: m }]);
    try {
      const r = await api<{ reply: Msg }>("POST", "/coach/messages", { message: m, date: localDate() }, { timeoutMs: 90_000 });
      setMessages((prev) => [...prev, r.reply]);
    } catch (e) {
      setMessages((prev) => [...prev, { _id: `err-${Date.now()}`, role: "assistant", content: (e as Error).message }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
      <Backdrop />
      <FlatList
        ref={list}
        data={messages}
        keyExtractor={(m) => m._id}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        ListHeaderComponent={
          <View style={{ gap: 10, marginBottom: 8 }}>
            <T color={colors.muted}>Your coach reads your training, food, sleep and weight data. Ask anything about lifting, nutrition or recovery.</T>
            <T variant="small" color={colors.faint}>Not medical advice. For pain, injury or health conditions, see a doctor or physiotherapist.</T>
            {provider === "mock" ? <T variant="small" color={colors.warn}>Basic mode: answers are rule-based until an AI key is added on the server.</T> : null}
            {needsConsent ? (
              <Card>
                <T variant="h3">Allow the AI coach?</T>
                <T variant="small">
                  To answer, LiftIQ sends your messages and a summary of your data (profile, workouts, food, sleep, steps and weight) to {sharedWith || "an outside AI provider"}.
                  {sharesForTraining ? " Google may use these chats to improve its products, and its human reviewers may read them, so don't share anything you want kept private." : ""}
                  {" "}You can turn this off any time in Progress → Account.
                </T>
                <Button title="Allow and continue" onPress={() => void setConsent(true)} loading={consenting} />
                {PRIVACY_URL ? <Button title="Read the privacy policy" variant="ghost" onPress={() => openUrl(PRIVACY_URL)} /> : null}
              </Card>
            ) : null}
            {messages.length === 0 && !needsConsent ? <Chips options={STARTERS.map((s) => ({ label: s, value: s }))} value={null} onChange={send} /> : null}
          </View>
        }
        renderItem={({ item }) => (
          <FadeIn style={{ alignSelf: item.role === "user" ? "flex-end" : "flex-start", maxWidth: "88%" }}>
          <View style={{
            padding: 12, borderRadius: 16, borderBottomRightRadius: item.role === "user" ? 4 : 16, borderBottomLeftRadius: item.role === "user" ? 16 : 4,
            backgroundColor: item.role === "user" ? colors.primaryDark : colors.card, borderWidth: item.role === "user" ? 0 : 1, borderColor: colors.border,
          }}>
            <T>{item.content}</T>
          </View>
          </FadeIn>
        )}
        ListFooterComponent={sending ? <Typing /> : undefined}
      />
      {needsConsent ? null : <View style={{ flexDirection: "row", gap: 8, padding: 12, paddingBottom: 12 + insets.bottom, borderTopWidth: 1, borderTopColor: colors.highlight, backgroundColor: colors.surface }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Ask your coach..."
          accessibilityLabel="Message to your coach"
          placeholderTextColor={colors.faint}
          multiline
          style={{ flex: 1, maxHeight: 120, minHeight: 44, backgroundColor: colors.cardAlt, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, color: colors.text, fontSize: 16 }}
        />
        <Tap onPress={() => send(text)} disabled={!text.trim() || sending} accessibilityRole="button" accessibilityLabel="Send message" accessibilityState={{ disabled: !text.trim() || sending }} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: text.trim() ? colors.primary : colors.cardAlt, alignItems: "center", justifyContent: "center", alignSelf: "flex-end" }}>
          <Ionicons name="arrow-up" size={22} color={text.trim() ? "#05210F" : colors.faint} />
        </Tap>
      </View>}
    </KeyboardAvoidingView>
  );
}
