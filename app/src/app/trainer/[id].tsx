import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, TextInput, View } from "react-native";
import { Bar, Button, Card, CardHeader, ListRow, Loading, Row, Screen, T } from "@/components/ui";
import { api, type Nutrients, type Readiness, type Targets } from "@/lib/api";
import { localDate, prettyDate } from "@/lib/date";
import { haptic } from "@/lib/haptics";
import { bandColor, colors, section } from "@/lib/theme";
import { useApi } from "@/lib/useApi";

interface ClientDetail {
  client: { id: string; name: string; goal: string | null; diet: string | null };
  readiness: Readiness; targets: Targets; today: Nutrients;
  nutrition7: { loggedDays: number; average: Nutrients | null };
  weight: { latest: { trend: number } | null; weeklyRate: number | null };
  sleep: { lastNight: number | null; avg7: number | null };
  steps: { today: number | null; avg7: number | null };
  training: { workoutsLast14: number; stalled: { name: string; best: number }[] };
  workouts: { date: string; dayName?: string; exercises: { name: string; sets: string[] }[] }[];
  notes: { id: string; text: string; at: string; read: boolean }[];
}

/** One client, as their trainer sees them: recovery, food, weight, training, and notes. */
export default function ClientScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useApi<ClientDetail>(`/trainer/clients/${id}?date=${localDate()}`);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  if (!data) return <Loading error={error} onRetry={reload} />;
  const { client: c, readiness: r, targets: t } = data;
  const avg = data.nutrition7.average;

  async function send() {
    setSending(true);
    try {
      await api("POST", `/trainer/clients/${id}/notes`, { text: note });
      haptic.success();
      setNote("");
      await reload();
    } catch (e) {
      Alert.alert("Couldn't send", (e as Error).message);
    } finally {
      setSending(false);
    }
  }

  function remove() {
    Alert.alert(`Remove ${c.name}?`, "You'll stop seeing their logs.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: async () => { await api("DELETE", `/trainer/clients/${id}`).catch(() => {}); router.back(); } },
    ]);
  }

  return (
    <Screen>
      <Card tint={bandColor(r.band)}>
        <CardHeader icon="person" color={bandColor(r.band)} title={c.name} subtitle={`Goal: ${c.goal ?? "-"} · diet: ${c.diet ?? "-"}`} />
        <T variant="h3">{`Readiness ${r.score} · ${r.headline}`}</T>
        <T variant="small">{r.components.sleep.detail}</T>
      </Card>

      <Card>
        <CardHeader icon="restaurant" color={section.food} title="Food" subtitle={`Logged ${data.nutrition7.loggedDays} of the last 7 days`} />
        <Bar label="Protein today" value={data.today.protein} max={t.protein} unit="g" color={colors.protein} />
        <Bar label="Calories today" value={data.today.kcal} max={t.kcal} unit="kcal" color={section.food} kind="max" />
        {avg ? <T variant="small">{`7-day average: ${Math.round(avg.kcal)} kcal, ${Math.round(avg.protein)} g protein`}</T> : null}
      </Card>

      <Card>
        <CardHeader icon="trending-up" color={section.progress} title="Body and recovery" />
        <T variant="small" color={colors.text}>{`Trend weight ${data.weight.latest?.trend ?? "-"} kg${data.weight.weeklyRate != null ? ` (${data.weight.weeklyRate > 0 ? "+" : ""}${data.weight.weeklyRate} kg/week)` : ""}`}</T>
        <T variant="small" color={colors.text}>{`Sleep ${data.sleep.lastNight ?? "-"} h last night, ${data.sleep.avg7 ? data.sleep.avg7.toFixed(1) : "-"} h average`}</T>
        <T variant="small" color={colors.text}>{`Steps ${data.steps.today ?? 0} today, ${data.steps.avg7 ? Math.round(data.steps.avg7) : "-"} average`}</T>
        {data.training.stalled.length ? <T variant="small" color={colors.warn}>{`Stalled: ${data.training.stalled.map((s) => s.name).join(", ")}`}</T> : null}
      </Card>

      <Card>
        <CardHeader icon="barbell" color={section.train} title="Recent workouts" subtitle={`${data.training.workoutsLast14} in the last 2 weeks`} />
        {data.workouts.length ? data.workouts.slice(0, 5).map((w, i) => (
          <View key={`${w.date}-${i}`} style={{ gap: 2, paddingTop: i ? 8 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
            <T style={{ fontWeight: "700" }}>{`${prettyDate(w.date)}${w.dayName ? ` · ${w.dayName}` : ""}`}</T>
            {w.exercises.map((e) => <T key={e.name} variant="small">{`${e.name}: ${e.sets.join(", ") || "-"}`}</T>)}
          </View>
        )) : <T variant="small">No workouts yet.</T>}
      </Card>

      <Card>
        <CardHeader icon="chatbox-ellipses" color={section.coach} title="Notes to client" subtitle="Shown on their Today screen" />
        {data.notes.map((n) => (
          <Row key={n.id} style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <T variant="small" color={colors.text} style={{ flex: 1 }}>{n.text}</T>
            <T variant="small" color={n.read ? colors.primary : colors.faint}>{n.read ? "Read" : "Sent"}</T>
          </Row>
        ))}
        <TextInput
          value={note} onChangeText={setNote} multiline maxLength={1000}
          placeholder="e.g. Great week! Add 2.5 kg to squats on Monday."
          placeholderTextColor={colors.faint} accessibilityLabel="Note to client"
          style={{ minHeight: 64, color: colors.text, fontSize: 15, backgroundColor: colors.cardAlt, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, textAlignVertical: "top" }}
        />
        <Button title="Send note" icon="send" onPress={send} loading={sending} disabled={!note.trim()} />
      </Card>
      <Card><ListRow first danger icon="person-remove-outline" label={`Remove ${c.name}`} onPress={remove} /></Card>
    </Screen>
  );
}
