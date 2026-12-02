import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, Chips, T } from "@/components/ui";
import { api, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { openUrl, PRIVACY_URL } from "@/lib/legal";
import { localDate } from "@/lib/date";
import { colors } from "@/lib/theme";

interface Msg { _id: string; role: "user" | "assistant"; content: string }

const STARTERS = [
  "How much protein should I eat?",
  "Veg dinner ideas to hit my protein",
  "Why is my bench stuck?",
  "Should I train today?",
  "Am I losing weight at a good rate?",
];

export default function Coach() {
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [provider, setProvider] = useState<string>("");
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
    api<{ messages: Msg[]; provider: string }>("GET", "/coach/messages").then((r) => { setMessages(r.messages); setProvider(r.provider); }).catch(() => {});
  }, []);

  async function send(message: string) {
    const m = message.trim();
    if (!m || sending) return;
    setText("");
    setSending(true);
    setMessages((prev) => [...prev, { _id: `tmp-${Date.now()}`, role: "user", content: m }]);
    try {
      const r = await api<{ reply: Msg }>("POST", "/coach/messages", { message: m, date: localDate() });
      setMessages((prev) => [...prev, r.reply]);
    } catch (e) {
      setMessages((prev) => [...prev, { _id: `err-${Date.now()}`, role: "assistant", content: (e as Error).message }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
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
                  To answer, LiftIQ sends your messages and a summary of your data (profile, workouts, food, sleep, steps and weight) to Anthropic,
                  which runs the Claude AI model. You can turn this off any time in Progress → Account.
                </T>
                <Button title="Allow and continue" onPress={() => void setConsent(true)} loading={consenting} />
                {PRIVACY_URL ? <Button title="Read the privacy policy" variant="ghost" onPress={() => openUrl(PRIVACY_URL)} /> : null}
              </Card>
            ) : null}
            {messages.length === 0 && !needsConsent ? <Chips options={STARTERS.map((s) => ({ label: s, value: s }))} value={null} onChange={send} /> : null}
          </View>
        }
        renderItem={({ item }) => (
          <View style={{
            alignSelf: item.role === "user" ? "flex-end" : "flex-start", maxWidth: "88%", padding: 12, borderRadius: 14,
            backgroundColor: item.role === "user" ? colors.primaryDark : colors.card, borderWidth: item.role === "user" ? 0 : 1, borderColor: colors.border,
          }}>
            <T>{item.content}</T>
          </View>
        )}
        ListFooterComponent={sending ? <ActivityIndicator color={colors.primary} style={{ marginTop: 8, alignSelf: "flex-start" }} /> : undefined}
      />
      {needsConsent ? null : <View style={{ flexDirection: "row", gap: 8, padding: 12, paddingBottom: 12 + insets.bottom, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.card }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Ask your coach..."
          placeholderTextColor={colors.faint}
          multiline
          style={{ flex: 1, maxHeight: 120, minHeight: 44, backgroundColor: colors.cardAlt, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, color: colors.text, fontSize: 16 }}
        />
        <Pressable onPress={() => send(text)} disabled={!text.trim() || sending} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: text.trim() ? colors.primary : colors.cardAlt, alignItems: "center", justifyContent: "center", alignSelf: "flex-end" }}>
          <Ionicons name="arrow-up" size={22} color={text.trim() ? "#05210F" : colors.faint} />
        </Pressable>
      </View>}
    </KeyboardAvoidingView>
  );
}
