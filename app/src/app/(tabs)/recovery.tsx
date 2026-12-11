import { router } from "expo-router";
import { useWindowDimensions, View } from "react-native";
import { NightPhoneCard } from "@/components/NightPhoneCard";
import { Bar, BarChart, Button, Card, CardHeader, CountUp, EmptyState, Loading, Ring, Row, Screen, T } from "@/components/ui";
import type { Readiness } from "@/lib/api";
import { dayOfMonth, localDate } from "@/lib/date";
import { bandColor, colors, section, statusColor } from "@/lib/theme";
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
      <Card style={{ alignItems: "center", paddingVertical: 20 }}>
        <Ring value={r.score} max={100} size={150} stroke={14} color={bandColor(r.band)} label={`Readiness ${r.score} out of 100`}>
          <CountUp variant="h1" value={r.score} />
          <T variant="small">readiness</T>
        </Ring>
        <T variant="h2">{r.headline}</T>
        <T style={{ textAlign: "center" }} color={colors.muted}>{r.advice}</T>
        <Button title={data.log ? "Update today's check-in" : "Do today's check-in"} icon="sunny" variant={data.log ? "secondary" : "primary"} onPress={() => router.push("/checkin")} style={{ alignSelf: "stretch", marginTop: 4 }} />
      </Card>

      <Card>
        <CardHeader icon="analytics" color={section.recovery} title="What's driving your score" subtitle="Four things make up readiness" />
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
        <CardHeader icon="body" color={section.recovery} title="Muscle recovery" subtitle="From your hard sets in the last few days" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
          {r.muscles.map((m) => (
            <View key={m.muscle} accessible accessibilityLabel={`${m.muscle}: ${m.status}`} style={{ width: "31.5%", padding: 10, borderRadius: 12, backgroundColor: colors.cardAlt, borderLeftWidth: 3, borderLeftColor: statusColor(m.status) }}>
              <T style={{ textTransform: "capitalize", fontWeight: "600" }} numberOfLines={1}>{m.muscle}</T>
              <T variant="small" color={statusColor(m.status)}>{m.status}</T>
            </View>
          ))}
        </View>
        <Row style={{ gap: 16, marginTop: 4 }}>
          {(["ready", "recovering", "fatigued"] as const).map((s) => (
            <Row key={s} style={{ gap: 6 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: statusColor(s) }} />
              <T variant="small" style={{ textTransform: "capitalize" }}>{s}</T>
            </Row>
          ))}
        </Row>
        <T variant="small" color={colors.faint}>Muscles usually recover 48–72 hours after a hard session.</T>
      </Card>

      <NightPhoneCard onSynced={reload} />

      <Card>
        <CardHeader icon="moon" color={section.recovery} title="Sleep" subtitle="Last 14 days · dashed line = 8 h goal" />
        {data.history.some((h) => h.sleepHours) ? (
          <BarChart
            width={width - 66}
            values={data.history.map((h) => h.sleepHours ?? 0)}
            labels={data.history.map((h, i) => (i % 2 === 0 ? dayOfMonth(h.date) : ""))}
            goal={8}
            color={section.recovery}
          />
        ) : <EmptyState icon="moon-outline" title="No sleep logged yet" text="Log sleep in your morning check-in to see your trend here." action={{ title: "Do the check-in", onPress: () => router.push("/checkin") }} />}
      </Card>
    </Screen>
  );
}
