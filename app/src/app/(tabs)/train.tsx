import { router } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { Button, Card, Loading, Row, Screen, T } from "@/components/ui";
import { api, type Plan, type Workout } from "@/lib/api";
import { localDate, prettyDate } from "@/lib/date";
import { bandColor, colors } from "@/lib/theme";
import { useApi } from "@/lib/useApi";

interface NextResponse extends Plan { readiness: { score: number; band: string; headline: string } }
interface HistoryItem { _id: string; date: string; dayName?: string; exerciseCount: number; setCount: number; volumeKg: number; startedAt: string; finishedAt: string }

export default function Train() {
  const date = localDate();
  const next = useApi<NextResponse>(`/workouts/next?date=${date}`);
  const active = useApi<{ workout: Workout | null }>("/workouts/active");
  const history = useApi<{ workouts: HistoryItem[] }>("/workouts");
  const [busy, setBusy] = useState<"plan" | "empty" | null>(null);

  if (!next.data) return <Loading error={next.error} onRetry={next.reload} />;
  const plan = next.data;
  const open = active.data?.workout;

  async function start(fromPlan: boolean) {
    setBusy(fromPlan ? "plan" : "empty");
    try {
      const { workout } = await api<{ workout: Workout }>("POST", "/workouts", { date, fromPlan });
      router.push(`/workout/${workout._id}`);
    } catch (e) {
      Alert.alert("Couldn't start workout", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const refresh = () => { void next.reload(); void active.reload(); void history.reload(); };

  return (
    <Screen refreshing={next.loading} onRefresh={refresh}>
      {open ? (
        <Card style={{ borderColor: colors.primary }}>
          <T variant="label">In progress</T>
          <T variant="h3">{open.dayName ?? "Workout"}</T>
          <Button title="Resume workout" onPress={() => router.push(`/workout/${open._id}`)} />
        </Card>
      ) : null}

      <Card>
        <T variant="label">{plan.program.name} · next up</T>
        <T variant="h2">{plan.dayName}</T>
        <T variant="small" color={bandColor(plan.readiness.band)}>Readiness {plan.readiness.score} · {plan.readiness.headline}</T>
        <View style={{ gap: 10, marginTop: 4 }}>
          {plan.exercises.map((e) => (
            <View key={e.exerciseId} style={{ gap: 2 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <T variant="h3" style={{ flex: 1 }}>{e.name}</T>
                <T variant="small" color={colors.text}>
                  {e.sets} × {e.suggestion.weight != null ? `${e.suggestion.weight} kg × ${e.suggestion.reps}` : `${e.repMin}-${e.repMax} reps`}
                </T>
              </Row>
              <T variant="small">{e.suggestion.note}</T>
            </View>
          ))}
        </View>
        {!open ? (
          <>
            <Button title="Start this workout" onPress={() => start(true)} loading={busy === "plan"} />
            <Button title="Start an empty workout" variant="ghost" onPress={() => start(false)} loading={busy === "empty"} />
          </>
        ) : null}
      </Card>

      <T variant="label" style={{ marginTop: 8 }}>History</T>
      {history.data?.workouts.length ? history.data.workouts.map((w) => (
        <Card key={w._id} onPress={() => router.push(`/workout/${w._id}`)}>
          <Row style={{ justifyContent: "space-between" }}>
            <T variant="h3">{w.dayName ?? "Workout"}</T>
            <T variant="small">{prettyDate(w.date)}</T>
          </Row>
          <T variant="small">
            {w.exerciseCount} exercises · {w.setCount} sets · {w.volumeKg.toLocaleString()} kg volume
            {w.finishedAt && w.startedAt ? ` · ${Math.round((Date.parse(w.finishedAt) - Date.parse(w.startedAt)) / 60000)} min` : ""}
          </T>
        </Card>
      )) : <T variant="small">No workouts yet. Your first one starts above.</T>}
    </Screen>
  );
}
