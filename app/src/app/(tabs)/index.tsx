import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, View } from "react-native";
import { Bar, Button, Card, Loading, Ring, Row, Screen, T } from "@/components/ui";
import { api, type Insight, type Nutrients, type Plan, type Readiness, type Targets, type WeightPoint } from "@/lib/api";
import { localDate } from "@/lib/date";
import { syncSteps } from "@/lib/steps";
import { bandColor, colors } from "@/lib/theme";
import { useApi } from "@/lib/useApi";

interface Dashboard {
  date: string;
  name: string;
  readiness: Readiness;
  targets: Targets;
  today: Nutrients;
  steps: { today: number | null; goal: number; kcal: number };
  sleep: { lastNight: number | null; avg7: number | null };
  weight: { latest: WeightPoint | null; weeklyRate: number | null };
  nextWorkout: Plan;
  insights: Insight[];
}

export default function Today() {
  const date = localDate();
  const { data, error, loading, reload } = useApi<Dashboard>(`/dashboard?date=${date}`);
  const [starting, setStarting] = useState(false);

  // Pull the latest step count from the phone each time Today opens (iPhone only).
  useFocusEffect(useCallback(() => {
    syncSteps().then((r) => { if (r.ok) void reload(); }).catch(() => {});
  }, [reload]));

  if (!data) return <Loading error={error} onRetry={reload} />;
  const { readiness: r, targets: t, today } = data;
  const kcalLeft = Math.round(t.kcal - today.kcal);

  async function startWorkout() {
    setStarting(true);
    try {
      const { workout } = await api<{ workout: { _id: string } }>("POST", "/workouts", { date, fromPlan: true });
      router.push(`/workout/${workout._id}`);
    } catch (e) {
      Alert.alert("Couldn't start workout", (e as Error).message);
    } finally {
      setStarting(false);
    }
  }

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <T variant="h2">Hi {data.name.split(" ")[0]} 👋</T>

      {/* Readiness */}
      <Card onPress={() => router.push("/(tabs)/recovery")}>
        <Row style={{ gap: 16 }}>
          <Ring value={r.score} max={100} size={96} stroke={10} color={bandColor(r.band)}>
            <T variant="h2">{r.score}</T>
            <T variant="small">ready</T>
          </Ring>
          <View style={{ flex: 1, gap: 4 }}>
            <T variant="label">Readiness</T>
            <T variant="h3" color={bandColor(r.band)}>{r.headline}</T>
            <T variant="small">{r.advice}</T>
          </View>
        </Row>
        {data.sleep.lastNight == null ? (
          <Button title="Log sleep & check-in (10 sec)" variant="secondary" onPress={() => router.push("/checkin")} />
        ) : null}
      </Card>

      {/* Today's workout */}
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <T variant="label">{`Today's workout · ${data.nextWorkout.program.name}`}</T>
            <T variant="h3">{data.nextWorkout.dayName}</T>
          </View>
          <Ionicons name="barbell" size={24} color={colors.primary} />
        </Row>
        {data.nextWorkout.exercises.slice(0, 4).map((e) => (
          <Row key={e.exerciseId} style={{ justifyContent: "space-between" }}>
            <T variant="small" color={colors.text} numberOfLines={1}>{e.name}</T>
            <T variant="small">{e.sets} × {e.suggestion.weight != null ? `${e.suggestion.weight} kg × ${e.suggestion.reps}` : `${e.repMin}-${e.repMax}`}</T>
          </Row>
        ))}
        {data.nextWorkout.exercises.length > 4 ? <T variant="small">+{data.nextWorkout.exercises.length - 4} more</T> : null}
        {r.band === "low" ? <T variant="small" color={colors.warn}>Volume reduced by one set per exercise because readiness is low.</T> : null}
        <Button title="Start workout" onPress={startWorkout} loading={starting} />
      </Card>

      {/* Nutrition */}
      <Card onPress={() => router.push("/(tabs)/food")}>
        <Row style={{ gap: 16 }}>
          <Ring value={today.kcal} max={t.kcal} size={96} stroke={10} color={today.kcal > t.kcal * 1.05 ? colors.danger : colors.primary}>
            <T variant="h3">{Math.abs(kcalLeft)}</T>
            <T variant="small">{kcalLeft >= 0 ? "kcal left" : "kcal over"}</T>
          </Ring>
          <View style={{ flex: 1, gap: 8 }}>
            <Bar label="Protein" value={today.protein} max={t.protein} unit="g" color={colors.protein} />
            <Bar label="Carbs" value={today.carbs} max={t.carbs} unit="g" color={colors.carbs} />
            <Bar label="Fat" value={today.fat} max={t.fat} unit="g" color={colors.fat} />
          </View>
        </Row>
      </Card>

      {/* Steps, sleep, weight */}
      <Row style={{ alignItems: "stretch" }}>
        <Card style={{ flex: 1 }} onPress={() => router.push("/(tabs)/progress")}>
          <Ionicons name="footsteps" size={18} color={colors.accent} />
          <T variant="h3">{data.steps.today?.toLocaleString() ?? "-"}</T>
          <T variant="small">of {data.steps.goal.toLocaleString()} steps</T>
        </Card>
        <Card style={{ flex: 1 }} onPress={() => router.push("/checkin")}>
          <Ionicons name="moon" size={18} color={colors.accent} />
          <T variant="h3">{data.sleep.lastNight != null ? `${data.sleep.lastNight.toFixed(1)} h` : "-"}</T>
          <T variant="small">sleep last night</T>
        </Card>
        <Card style={{ flex: 1 }} onPress={() => router.push("/(tabs)/progress")}>
          <Ionicons name="scale" size={18} color={colors.accent} />
          <T variant="h3">{data.weight.latest ? `${data.weight.latest.trend}` : "-"}</T>
          <T variant="small">{data.weight.weeklyRate != null ? `${data.weight.weeklyRate > 0 ? "+" : ""}${data.weight.weeklyRate} kg/wk` : "kg trend"}</T>
        </Card>
      </Row>

      {/* Insights */}
      {data.insights.length ? (
        <Card>
          <T variant="label">Insights</T>
          {data.insights.map((i) => (
            <View key={i.id} style={{ gap: 2, paddingVertical: 4 }}>
              <T variant="h3">{i.title}</T>
              <T variant="small">{i.text}</T>
            </View>
          ))}
        </Card>
      ) : null}

      <Button title="Ask the AI coach" variant="secondary" onPress={() => router.push("/coach")} />
    </Screen>
  );
}
