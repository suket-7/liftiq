import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Button, Card, CardHeader, EmptyState, IconButton, Loading, Row, Screen, SectionHeader, T } from "@/components/ui";
import { api, type Plan, type Routine, type Workout } from "@/lib/api";
import { useExercises } from "@/lib/exercises";
import { localDate, prettyDate } from "@/lib/date";
import { bandColor, colors, section } from "@/lib/theme";
import { useApi } from "@/lib/useApi";

interface NextResponse extends Plan { readiness: { score: number; band: string; headline: string } }
interface HistoryItem { _id: string; date: string; dayName?: string; exerciseCount: number; setCount: number; volumeKg: number; startedAt: string; finishedAt: string }

export default function Train() {
  const date = localDate();
  const next = useApi<NextResponse>(`/workouts/next?date=${date}`);
  const active = useApi<{ workout: Workout | null }>("/workouts/active");
  const history = useApi<{ workouts: HistoryItem[] }>("/workouts");
  const routines = useApi<{ routines: Routine[] }>("/routines");
  const cardio = useApi<{ minutes: number; kcal: number; sessions: unknown[] }>(`/cardio?date=${date}&days=7`);
  const { byId } = useExercises();
  const [busy, setBusy] = useState<string | null>(null);

  if (!next.data) return <Loading error={next.error} onRetry={next.reload} />;
  const plan = next.data;
  const open = active.data?.workout;

  async function start(fromPlan: boolean, routineId?: string) {
    setBusy(routineId ?? (fromPlan ? "plan" : "empty"));
    try {
      const { workout } = await api<{ workout: Workout }>("POST", "/workouts", { date, fromPlan, routineId });
      router.push(`/workout/${workout._id}`);
    } catch (e) {
      Alert.alert("Couldn't start workout", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const refresh = () => { void next.reload(); void active.reload(); void history.reload(); void routines.reload(); void cardio.reload(); };

  const minutes = (w: HistoryItem) => {
    if (!w.finishedAt || !w.startedAt) return null;
    const m = Math.round((Date.parse(w.finishedAt) - Date.parse(w.startedAt)) / 60000);
    return m >= 1 ? m : null;
  };

  return (
    <Screen refreshing={next.loading} onRefresh={refresh}>
      {open ? (
        <Card tint={section.train}>
          <CardHeader icon="timer" color={section.train} title={open.dayName ?? "Workout"} subtitle="In progress" />
          <Button title="Resume workout" icon="play" onPress={() => router.push(`/workout/${open._id}`)} />
        </Card>
      ) : null}

      {/* Next session from the program */}
      <Card>
        <CardHeader icon="barbell" color={section.train} title={plan.dayName} subtitle={`Next up · ${plan.program.name}`}
          right={<Pill text={`Ready ${plan.readiness.score}`} color={bandColor(plan.readiness.band)} />} />
        <Button title="Change program or build your own" icon="swap-horizontal" variant="ghost" style={{ height: 34 }} onPress={() => router.push("/programs")} />
        <View style={{ marginTop: 4 }}>
          {plan.exercises.map((e, i) => (
            <View key={e.exerciseId} style={{ gap: 2, paddingVertical: 10, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: colors.border }}>
              <Row style={{ justifyContent: "space-between" }}>
                <T style={{ flex: 1, fontWeight: "600" }}>{e.name}</T>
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
            <Button title="Start this workout" icon="play" onPress={() => start(true)} loading={busy === "plan"} />
            <Button title="Start an empty workout" icon="add" variant="ghost" onPress={() => start(false)} loading={busy === "empty"} />
          </>
        ) : null}
      </Card>

      {/* My workouts */}
      <SectionHeader title="My workouts" icon="bookmark" action={{ title: "New", icon: "add", onPress: () => router.push("/routine/new") }} />
      {routines.data?.routines.length ? routines.data.routines.map((r) => (
        <Card key={r._id}>
          <CardHeader icon="bookmark" color={section.train} title={r.name} subtitle={`${r.exercises.length} exercise${r.exercises.length === 1 ? "" : "s"}`}
            right={<IconButton icon="create-outline" label={`Edit ${r.name}`} color={colors.muted} size={20} onPress={() => router.push(`/routine/${r._id}`)} />} />
          <T variant="small" numberOfLines={2}>{r.exercises.map((e) => byId(e.exerciseId)?.name ?? e.exerciseId).join(" · ")}</T>
          {!open ? <Button title="Start" icon="play" variant="secondary" loading={busy === r._id} onPress={() => start(false, r._id)} /> : null}
        </Card>
      )) : (
        <Card>
          <EmptyState icon="construct-outline" title="Build your own workout" text="Pick your favourite exercises, set your sets and reps, and start it any day."
            action={{ title: "Create a workout", icon: "add", onPress: () => router.push("/routine/new") }} />
        </Card>
      )}

      <Card onPress={() => router.push("/cardio")} accessibilityLabel="Cardio and sports">
        <CardHeader icon="heart" color={colors.accent} title="Cardio & sports"
          subtitle={cardio.data?.sessions.length ? `${cardio.data.minutes} min this week · about ${cardio.data.kcal.toLocaleString()} kcal` : "Walks, runs, cricket, badminton, yoga…"}
          right={<Ionicons name="add-circle" size={26} color={colors.accent} />} />
      </Card>

      <Card onPress={() => router.push("/exercises")} accessibilityLabel="Open the exercise library">
        <CardHeader icon="library" color={section.train} title="Exercise library" subtitle="95 exercises, animations and how-to tips"
          right={<Ionicons name="chevron-forward" size={18} color={colors.faint} />} />
      </Card>

      {/* History */}
      <SectionHeader title="History" icon="time" />
      {history.data?.workouts.length ? (
        <Card>
          {history.data.workouts.map((w, i) => (
            <Pressable
              key={w._id}
              onPress={() => router.push(`/workout/${w._id}`)}
              accessibilityRole="button"
              accessibilityLabel={`${w.dayName ?? "Workout"} on ${prettyDate(w.date)}, ${w.setCount} sets. Opens details.`}
              style={({ pressed }) => ({ paddingVertical: 12, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: colors.border, opacity: pressed ? 0.6 : 1 })}
            >
              <Row style={{ justifyContent: "space-between" }}>
                <T style={{ fontWeight: "600", flex: 1 }} numberOfLines={1}>{w.dayName ?? "Workout"}</T>
                <T variant="small">{prettyDate(w.date)}</T>
                <Ionicons name="chevron-forward" size={14} color={colors.faint} />
              </Row>
              <T variant="small">
                {w.exerciseCount} exercises · {w.setCount} sets · {w.volumeKg.toLocaleString()} kg{minutes(w) != null ? ` · ${minutes(w)} min` : ""}
              </T>
            </Pressable>
          ))}
        </Card>
      ) : (
        <Card><EmptyState icon="barbell-outline" title="No workouts yet" text="Finish your first workout and it will show up here, with your sets, volume and time." /></Card>
      )}
    </Screen>
  );
}

/** A small rounded label, e.g. "Ready 72". */
function Pill({ text, color }: { text: string; color: string }) {
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: color + "22", borderWidth: 1, borderColor: color + "55" }}>
      <T variant="small" color={color} style={{ fontWeight: "700" }}>{text}</T>
    </View>
  );
}
