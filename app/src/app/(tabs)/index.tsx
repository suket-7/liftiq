import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bar, Button, Card, CardHeader, CountUp, IconBadge, Loading, Ring, Row, Screen, T, Tap } from "@/components/ui";
import { WaterCard } from "@/components/WaterCard";
import { SyncStatus } from "@/components/SyncStatus";
import { remindersSupported } from "@/lib/reminders";
import { api, type Insight, type Nutrients, type Plan, type PlanStep, type Readiness, type Targets, type TodayPlan, type WeightPoint } from "@/lib/api";
import { localDate } from "@/lib/date";
import { syncSteps } from "@/lib/steps";
import { isHealthConnected, lastHealthSync, syncHealth } from "@/lib/health";
import { syncNightPhone } from "@/lib/nightPhone";
import { bandColor, colors, section } from "@/lib/theme";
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
  water?: { ml: number; goal: number };
  nextWorkout: Plan;
  plan?: TodayPlan;
  trainerNotes?: { id: string; text: string; from: string }[];
  insights: Insight[];
}

const STEP_COLOR: Record<PlanStep["id"], string> = {
  train: section.train, rest: section.recovery, eat: section.food, sleep: section.recovery, move: section.today, checkin: section.recovery,
};

function greeting(hour: number) {
  if (hour < 5) return "Up late";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default function Today() {
  const date = localDate();
  const { data, error, loading, reload, stale } = useApi<Dashboard>(`/dashboard?date=${date}`);
  const [starting, setStarting] = useState(false);
  const insets = useSafeAreaInsets();
  const summary = useApi<{ streaks: { logging: number; workoutWeeks: number } }>(`/progress/summary?date=${date}`);
  // Offer reminders once, until the user sets them up or says not now.
  const [askReminders, setAskReminders] = useState(false);
  useEffect(() => {
    if (!remindersSupported) return;
    void Promise.all([AsyncStorage.getItem("liftiq_reminders"), AsyncStorage.getItem("liftiq_reminders_prompt")])
      .then(([set, dismissed]) => setAskReminders(!set && !dismissed));
  }, []);
  const dismissReminders = () => { setAskReminders(false); void AsyncStorage.setItem("liftiq_reminders_prompt", "1"); };

  // Pull the latest steps (and sleep and resting heart rate, if a health app is connected) when Today opens.
  useFocusEffect(useCallback(() => {
    // Last night's phone use (Android, if turned on) feeds the sleep part of readiness.
    syncNightPhone().then((r) => { if (r) void reload(); }).catch(() => {});
    (async () => {
      if (await isHealthConnected()) {
        const last = await lastHealthSync();
        if (last && Date.now() - last < 30 * 60_000) return; // at most every 30 minutes
        if (await syncHealth(3)) void reload();
      } else {
        const r = await syncSteps();
        if (r.ok) void reload();
      }
    })().catch(() => {});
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

  const firstName = data.name.split(" ")[0];
  const tint = bandColor(r.band);
  const capitalize = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

  return (
    <Screen refreshing={loading} onRefresh={() => { void reload(); void summary.reload(); }}>
      <View style={{ height: insets.top }} />
      <SyncStatus stale={stale} />

      {/* Hero: greeting and readiness, tinted by how ready you are */}
      <Card style={{ paddingVertical: 20 }} onPress={() => router.push("/(tabs)/recovery")}
        accessibilityLabel={`${greeting(new Date().getHours())}, ${firstName}. Readiness ${r.score} out of 100. ${r.headline}. Opens recovery.`}>
        <T variant="small">{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</T>
        <T variant="h1">{greeting(new Date().getHours())}, {firstName}</T>
        {summary.data && summary.data.streaks.logging >= 2 ? (
          <Tap onPress={() => router.push(`/share?kind=streak&days=${summary.data!.streaks.logging}&weeks=${summary.data!.streaks.workoutWeeks}`)} style={{ alignSelf: "flex-start" }}
            accessibilityRole="button" accessibilityLabel={`${summary.data.streaks.logging}-day logging streak. Tap to share.`}>
            <Row style={{ gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: colors.warn + "1F", borderWidth: 1, borderColor: colors.warn + "44" }}>
              <Ionicons name="flame" size={14} color={colors.warn} />
              <T variant="small" color={colors.warn} style={{ fontWeight: "700" }}>{summary.data.streaks.logging}-day logging streak</T>
              <Ionicons name="share-social-outline" size={13} color={colors.warn} />
            </Row>
          </Tap>
        ) : null}
        <Row style={{ gap: 16, marginTop: 6 }}>
          <Ring value={r.score} max={100} size={100} stroke={10} color={tint}>
            <CountUp value={r.score} />
            <T variant="small">ready</T>
          </Ring>
          <View style={{ flex: 1, gap: 4 }}>
            <T variant="label" color={tint}>Readiness</T>
            <T variant="h3">{r.headline}</T>
            <T variant="small">{r.advice}</T>
          </View>
        </Row>
        {data.sleep.lastNight == null ? (
          <Button title="Log sleep & check-in (10 sec)" icon="moon" variant="secondary" onPress={() => router.push("/checkin")} />
        ) : null}
      </Card>

      {/* Unread notes from the user's trainer */}
      {data.trainerNotes?.length ? (
        <Card tint={section.train}>
          <CardHeader icon="ribbon" color={section.train} title={`From ${data.trainerNotes[0].from}`} subtitle="Your trainer" />
          {data.trainerNotes.map((n) => <T key={n.id}>{n.text}</T>)}
          <Button title="Got it" icon="checkmark" variant="secondary" onPress={() => { void api("PUT", "/social/notes/read").then(() => reload()); }} />
        </Card>
      ) : null}

      {/* Today's plan: what to do and why */}
      {data.plan?.steps.length ? (
        <Card tint={section.coach}>
          <CardHeader icon="compass" color={section.coach} title="Your plan for today" subtitle={data.plan.headline} />
          <View style={{ marginTop: 4 }}>
            {data.plan.steps.map((s, i) => {
              const open = s.id === "train" ? startWorkout
                : s.id === "eat" ? () => router.push("/food/add")
                : s.id === "checkin" || s.id === "sleep" ? () => router.push("/checkin")
                : undefined;
              const body = (
                <Row style={{ alignItems: "flex-start", gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                  <IconBadge icon={s.icon as Parameters<typeof IconBadge>[0]["icon"]} color={STEP_COLOR[s.id]} size={32} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T style={{ fontWeight: "700" }}>{s.title}</T>
                    <T variant="small">{s.why}</T>
                  </View>
                  {open ? <Ionicons name="chevron-forward" size={16} color={colors.faint} style={{ marginTop: 8 }} /> : null}
                </Row>
              );
              return open
                ? <Tap key={s.id} onPress={open} scaleTo={0.98} accessibilityRole="button" accessibilityLabel={`${s.title}. ${s.why}`}>{body}</Tap>
                : <View key={s.id} accessible accessibilityLabel={`${s.title}. ${s.why}`}>{body}</View>;
            })}
          </View>
        </Card>
      ) : null}

      {/* Sunday to Tuesday: last week's review */}
      {[0, 1, 2].includes(new Date().getDay()) ? (
        <Card tint={section.coach} onPress={() => router.push("/review")} accessibilityLabel="Your weekly review is ready">
          <CardHeader icon="sparkles" color={section.coach} title="Your weekly review is ready" subtitle="What went well, and your one change for next week"
            right={<Ionicons name="chevron-forward" size={18} color={colors.faint} />} />
        </Card>
      ) : null}

      {/* Today's workout */}
      <Card>
        <CardHeader icon="barbell" color={section.train} title={data.nextWorkout.dayName} subtitle={`Today's workout · ${data.nextWorkout.program.name}`} />
        <View style={{ gap: 6, marginTop: 4 }}>
          {data.nextWorkout.exercises.slice(0, 4).map((e) => (
            <Row key={e.exerciseId} style={{ justifyContent: "space-between" }}>
              <T variant="small" color={colors.text} numberOfLines={1} style={{ flex: 1 }}>{e.name}</T>
              <T variant="small">{e.sets} × {e.suggestion.weight != null ? `${e.suggestion.weight} kg × ${e.suggestion.reps}` : `${e.repMin}-${e.repMax}`}</T>
            </Row>
          ))}
          {data.nextWorkout.exercises.length > 4 ? <T variant="small" color={colors.faint}>+{data.nextWorkout.exercises.length - 4} more</T> : null}
        </View>
        {r.band === "low" ? <T variant="small" color={colors.warn}>One set less per exercise today, because readiness is low.</T> : null}
        <Button title="Start workout" icon="play" onPress={startWorkout} loading={starting} />
      </Card>

      {/* Nutrition */}
      <Card onPress={() => router.push("/(tabs)/food")} accessibilityLabel={`${Math.abs(kcalLeft)} calories ${kcalLeft >= 0 ? "left" : "over"} today. Opens food log.`}>
        <CardHeader icon="restaurant" color={section.food} title="Nutrition" subtitle={`Target ${t.kcal.toLocaleString()} kcal${t.dayType === "training" ? " · training day" : t.dayType === "rest" ? " · rest day" : ""}`}
          right={<Ionicons name="chevron-forward" size={18} color={colors.faint} />} />
        <Row style={{ gap: 16, marginTop: 4 }}>
          <Ring value={today.kcal} max={t.kcal} size={96} stroke={10} color={kcalLeft < -t.kcal * 0.05 ? colors.danger : section.food}>
            <CountUp variant="h3" value={Math.abs(kcalLeft)} />
            <T variant="small">{kcalLeft >= 0 ? "kcal left" : "kcal over"}</T>
          </Ring>
          <View style={{ flex: 1, gap: 8 }}>
            <Bar label="Protein" value={today.protein} max={t.protein} unit="g" color={colors.protein} />
            <Bar label="Carbs" value={today.carbs} max={t.carbs} unit="g" color={colors.carbs} />
            <Bar label="Fat" value={today.fat} max={t.fat} unit="g" color={colors.fat} />
          </View>
        </Row>
      </Card>

      <WaterCard date={date} ml={data.water?.ml} goal={data.water?.goal} />

      {askReminders ? (
        <Card>
          <CardHeader icon="notifications" color={colors.accent} title="Turn on reminders?" subtitle="Check-in, weigh-in, meals, water and workout days" />
          <Row>
            <View style={{ flex: 1 }}><Button title="Not now" variant="ghost" onPress={dismissReminders} /></View>
            <View style={{ flex: 1 }}><Button title="Set up" icon="notifications-outline" variant="secondary" onPress={() => { dismissReminders(); router.push("/reminders"); }} /></View>
          </Row>
        </Card>
      ) : null}

      {/* Steps, sleep, weight */}
      <Row style={{ alignItems: "stretch", gap: 12 }}>
        <StatTile icon="footsteps" color={section.today} value={data.steps.today?.toLocaleString() ?? "–"} label={`of ${data.steps.goal.toLocaleString()} steps`}
          onPress={() => router.push("/(tabs)/progress")} a11y={`${data.steps.today ?? 0} of ${data.steps.goal} steps`} />
        <StatTile icon="moon" color={section.recovery} value={data.sleep.lastNight != null ? `${data.sleep.lastNight.toFixed(1)} h` : "–"} label="sleep last night"
          onPress={() => router.push("/checkin")} a11y={data.sleep.lastNight != null ? `${data.sleep.lastNight.toFixed(1)} hours of sleep last night` : "Sleep not logged. Opens check-in."} />
        <StatTile icon="scale" color={section.progress} value={data.weight.latest ? `${data.weight.latest.trend.toFixed(1)}` : "–"}
          label={data.weight.weeklyRate != null ? `kg · ${data.weight.weeklyRate > 0 ? "+" : ""}${data.weight.weeklyRate.toFixed(2)}/wk` : "kg trend"}
          onPress={() => router.push("/(tabs)/progress")} a11y={data.weight.latest ? `Weight trend ${data.weight.latest.trend.toFixed(1)} kilograms` : "Weight not logged"} />
      </Row>

      {/* Insights */}
      {data.insights.length ? (
        <Card>
          <CardHeader icon="bulb" color={colors.warn} title="Insights" subtitle="What stands out in your data" />
          {data.insights.map((i) => (
            <Row key={i.id} style={{ gap: 10, alignItems: "flex-start", marginTop: 4 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.warn, marginTop: 8 }} />
              <View style={{ flex: 1, gap: 2 }}>
                <T style={{ fontWeight: "700" }}>{i.title}</T>
                <T variant="small">{capitalize(i.text)}</T>
              </View>
            </Row>
          ))}
        </Card>
      ) : null}

      {/* AI coach */}
      <Card tint={section.coach} onPress={() => router.push("/coach")} accessibilityLabel="Ask the AI coach">
        <CardHeader icon="chatbubbles" color={section.coach} title="Ask the AI coach" subtitle="Questions answered from your own data"
          right={<Ionicons name="chevron-forward" size={18} color={colors.faint} />} />
      </Card>
    </Screen>
  );
}

/** A small square stat (steps, sleep, weight). Three of these share a row evenly. */
function StatTile({ icon, color, value, label, onPress, a11y }: {
  icon: "footsteps" | "moon" | "scale"; color: string; value: string; label: string; onPress: () => void; a11y: string;
}) {
  return (
    <Card style={{ flex: 1, gap: 6, padding: 14 }} onPress={onPress} accessibilityLabel={a11y}>
      <IconBadge icon={icon} color={color} size={32} />
      <T variant="h3" numberOfLines={1}>{value}</T>
      <T variant="small" numberOfLines={2}>{label}</T>
    </Card>
  );
}
