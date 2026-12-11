import { router } from "expo-router";
import { View } from "react-native";
import { Button, Card, CardHeader, Loading, Row, Screen, T } from "@/components/ui";
import { localDate, prettyDate } from "@/lib/date";
import { colors, section } from "@/lib/theme";
import { useApi } from "@/lib/useApi";

export interface WeekStats {
  weekStart: string; weekEnd: string; workouts: number; plannedWorkouts: number; sets: number;
  records: { name: string; e1rm: number }[]; loggedDays: number; avgKcal: number | null; avgProtein: number | null;
  kcalTarget: number; proteinTarget: number; avgSleep: number | null; sleepGoal: number; avgSteps: number | null; stepGoal: number;
  weightChange: number | null; goal: string;
}
export interface WeeklyReview { weekStart: string; stats: WeekStats; text: string; provider: string }

function Stat({ label, value, goal, good }: { label: string; value: string; goal?: string; good?: boolean }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: "45%", backgroundColor: colors.cardAlt, borderRadius: 14, padding: 12, gap: 2 }}>
      <T variant="label">{label}</T>
      <T variant="h2" color={good === undefined ? undefined : good ? colors.primary : colors.warn}>{value}</T>
      {goal ? <T variant="small">{goal}</T> : null}
    </View>
  );
}

/** The Sunday review: last week in numbers, what went well, and the one change to make next. */
export default function Review() {
  const { data, error, reload } = useApi<{ review: WeeklyReview }>(`/review/weekly?date=${localDate()}`);
  if (!data) return <Loading error={error} onRetry={reload} />;
  const { stats: s, text, provider } = data.review;
  const sleep = s.avgSleep != null ? `${s.avgSleep.toFixed(1)} h` : "–";
  return (
    <Screen>
      <T variant="small">{`${prettyDate(s.weekStart)} – ${prettyDate(s.weekEnd)}`}</T>
      <Row style={{ flexWrap: "wrap", gap: 10 }}>
        <Stat label="Workouts" value={`${s.workouts}/${s.plannedWorkouts}`} goal={`${s.sets} hard sets`} good={s.workouts >= s.plannedWorkouts} />
        <Stat label="Protein" value={s.avgProtein != null ? `${s.avgProtein} g` : "–"} goal={`target ${s.proteinTarget} g`} good={s.avgProtein != null ? s.avgProtein >= s.proteinTarget * 0.9 : undefined} />
        <Stat label="Sleep" value={sleep} goal={`goal ${s.sleepGoal} h`} good={s.avgSleep != null ? s.avgSleep >= s.sleepGoal - 0.75 : undefined} />
        <Stat label="Weight" value={s.weightChange != null ? `${s.weightChange > 0 ? "+" : ""}${s.weightChange} kg` : "–"} goal={`goal: ${s.goal}`} />
      </Row>
      {s.records.length ? (
        <Card tint={colors.warn}>
          <CardHeader icon="trophy" color={colors.warn} title={`${s.records.length} new record${s.records.length > 1 ? "s" : ""}`} subtitle={s.records.map((r) => `${r.name} ~${r.e1rm} kg`).join(" · ")} />
        </Card>
      ) : null}
      <Card tint={section.coach}>
        <CardHeader icon="sparkles" color={section.coach} title="Your coach's review" subtitle={provider === "mock" ? "From your numbers" : "Written by your AI coach"} />
        <T>{text}</T>
      </Card>
      <Button title="Share my week" icon="share-social-outline" variant="secondary" onPress={() => router.push("/share?kind=week")} />
      <Button title="Ask the coach about it" icon="chatbubbles-outline" variant="ghost" onPress={() => router.push("/coach")} />
    </Screen>
  );
}
