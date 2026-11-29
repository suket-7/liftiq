import { router } from "expo-router";
import { useWindowDimensions, View } from "react-native";
import { Bar, BarChart, Button, Card, Loading, Ring, Row, Screen, T } from "@/components/ui";
import type { Readiness } from "@/lib/api";
import { localDate, shortDay } from "@/lib/date";
import { bandColor, colors, statusColor } from "@/lib/theme";
import { useApi } from "@/lib/useApi";

interface RecoveryResponse {
  log: { sleepHours?: number; soreness?: number; energy?: number; stress?: number; motivation?: number } | null;
  readiness: Readiness;
  history: { date: string; sleepHours?: number; sleepQuality?: number }[];
}

const COMPONENT_LABELS = { sleep: "Sleep", wellness: "How you feel", load: "Training load", nutrition: "Yesterday's nutrition" } as const;

export default function Recovery() {
  const date = localDate();
  const { width } = useWindowDimensions();
  const { data, error, loading, reload } = useApi<RecoveryResponse>(`/recovery?date=${date}`);
  if (!data) return <Loading error={error} onRetry={reload} />;
  const r = data.readiness;

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Card style={{ alignItems: "center" }}>
        <Ring value={r.score} max={100} size={150} stroke={14} color={bandColor(r.band)}>
          <T variant="h1">{r.score}</T>
          <T variant="small">readiness</T>
        </Ring>
        <T variant="h2" color={bandColor(r.band)}>{r.headline}</T>
        <T style={{ textAlign: "center" }} color={colors.muted}>{r.advice}</T>
        <Button title={data.log ? "Update today's check-in" : "Do today's check-in"} onPress={() => router.push("/checkin")} style={{ alignSelf: "stretch" }} />
      </Card>

      <Card>
        <T variant="h3">{"What's driving your score"}</T>
        {(Object.keys(COMPONENT_LABELS) as (keyof typeof COMPONENT_LABELS)[]).map((k) => {
          const c = r.components[k];
          return (
            <View key={k} style={{ gap: 2 }}>
              <Bar label={`${COMPONENT_LABELS[k]} · ${Math.round(c.weight * 100)}% of score`} value={c.score} max={100} color={c.missing ? colors.faint : c.score >= 75 ? colors.primary : c.score >= 50 ? colors.warn : colors.danger} />
              <T variant="small">{c.detail}</T>
            </View>
          );
        })}
      </Card>

      <Card>
        <T variant="h3">Muscle recovery</T>
        <T variant="small">Based on hard sets in the last few days. Recovery takes roughly 48-72 h after a hard session.</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
          {r.muscles.map((m) => (
            <View key={m.muscle} style={{ width: "31%", padding: 10, borderRadius: 10, backgroundColor: colors.cardAlt, borderLeftWidth: 4, borderLeftColor: statusColor(m.status) }}>
              <T style={{ textTransform: "capitalize", fontWeight: "600" }}>{m.muscle}</T>
              <T variant="small" color={statusColor(m.status)}>{m.status}</T>
            </View>
          ))}
        </View>
        <Row style={{ gap: 16, marginTop: 4 }}>
          {(["ready", "recovering", "fatigued"] as const).map((s) => <T key={s} variant="small" color={statusColor(s)}>● {s}</T>)}
        </Row>
      </Card>

      <Card>
        <T variant="h3">Sleep · last 14 days</T>
        {data.history.some((h) => h.sleepHours) ? (
          <BarChart
            width={width - 66}
            values={data.history.map((h) => h.sleepHours ?? 0)}
            labels={data.history.map((h, i) => (i % 3 === 0 ? shortDay(h.date).split(" ")[0] : ""))}
            goal={8}
          />
        ) : <T variant="small">Log sleep in your morning check-in to see trends.</T>}
      </Card>
    </Screen>
  );
}
