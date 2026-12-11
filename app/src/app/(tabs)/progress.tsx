import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, ScrollView, useWindowDimensions, View } from "react-native";
import { BarChart, Button, Card, CardHeader, Chips, EmptyState, Input, LineChart, ListRow, Row, Screen, T } from "@/components/ui";
import { api, type User, type WeightPoint } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { HEALTH_NOTICE, openUrl, PRIVACY_URL, SUPPORT_EMAIL, TERMS_URL } from "@/lib/legal";
import { localDate, shortDay, shiftDate, weekdayShort } from "@/lib/date";
import { syncSteps } from "@/lib/steps";
import { colors, section } from "@/lib/theme";
import { useToast } from "@/lib/toast";
import { send } from "@/lib/outbox";
import { useApi } from "@/lib/useApi";
import { StreaksCard, WeekCard, type Summary } from "@/components/WeekSummary";
import { MeasurementsCard, PhotosCard, VolumeCard } from "@/components/ProgressExtras";
import { SyncStatus } from "@/components/SyncStatus";
import { remindersSupported } from "@/lib/reminders";

interface WeightResponse { points: WeightPoint[]; weeklyRate: number | null; latest: WeightPoint | null; goal?: string }
interface Lift { exerciseId: string; name: string; e1rm: number; sessions: number }
interface LiftPoints { points: { date: string; e1rm: number; topSet: { weight: number; reps: number; rir?: number } | null }[] }

function rateMessage(rate: number | null, kg: number | undefined, goal?: string) {
  if (rate === null || !kg) return "Weigh in most mornings (after the toilet, before food) to see your real trend.";
  const pct = (rate / kg) * 100;
  if (goal === "cut") return pct <= -0.2 && pct >= -1.2 ? "Right in the 0.5-1%/week fat-loss zone." : pct > -0.2 ? "Slower than planned for a cut." : "Faster than ~1%/week - you may lose muscle.";
  if (goal === "bulk") return pct >= 0.1 && pct <= 0.6 ? "Lean-gain pace (~0.25-0.5%/week)." : pct < 0.1 ? "Not gaining yet - eat a little more." : "Gaining fast - mostly fat at this rate.";
  return Math.abs(pct) < 0.25 ? "Stable - good for maintenance or recomp." : "Drifting - check calories.";
}

export default function Progress() {
  const date = localDate();
  const { width } = useWindowDimensions();
  const chartW = width - 66;
  const { user, logout, logoutEverywhere, setUser } = useAuth();
  const toast = useToast();

  function revokeAi() {
    api<{ user: User }>("PUT", "/me/ai-consent", { consent: false })
      .then((r) => { setUser(r.user); toast("The AI coach will ask before it reads your data again"); })
      .catch((e: Error) => toast(e.message, "error"));
  }
  function revokePhoto() {
    api<{ user: User }>("PUT", "/me/photo-consent", { consent: false })
      .then((r) => { setUser(r.user); toast("Photo logging will ask before it sends a photo again"); })
      .catch((e: Error) => toast(e.message, "error"));
  }
  function confirmLogout() {
    Alert.alert("Log out?", "You can log back in any time with your email and password.", [
      { text: "Cancel", style: "cancel" },
      { text: "Log out", style: "destructive", onPress: () => void logout().then(() => router.replace("/login")) },
    ]);
  }
  function confirmLogoutEverywhere() {
    Alert.alert("Log out of all devices?", "Use this if you lost a phone or think someone else is using your account. You'll need to log in again on every device, including this one.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Log out everywhere", style: "destructive",
        onPress: () => void logoutEverywhere().then(() => router.replace("/login")).catch((e: Error) => toast(e.message, "error")),
      },
    ]);
  }
  const weight = useApi<WeightResponse>(`/weight?date=${date}&days=60`);
  const steps = useApi<{ days: { date: string; steps: number }[] }>(`/steps?date=${date}`);
  const lifts = useApi<{ lifts: Lift[] }>("/stats/lifts");
  const summary = useApi<Summary>(`/progress/summary?date=${date}`);
  const [kg, setKg] = useState("");
  const [stepInput, setStepInput] = useState("");
  const [liftId, setLiftId] = useState<string | null>(null);
  const [liftPoints, setLiftPoints] = useState<LiftPoints["points"]>([]);

  useEffect(() => {
    const id = liftId ?? lifts.data?.lifts[0]?.exerciseId;
    if (!id) return;
    api<LiftPoints>("GET", `/stats/exercise/${id}`).then((r) => setLiftPoints(r.points)).catch(() => {});
  }, [liftId, lifts.data]);

  async function saveWeight() {
    const v = Number(kg.replace(",", "."));
    if (!(v > 30 && v < 250)) return toast("Enter your weight in kg, e.g. 72.5", "error");
    try {
      const r = await send({ method: "PUT", path: "/weight", body: { date, kg: v }, key: `weight:${date}` });
      setKg("");
      toast(r.queued ? "Saved on this phone. It will sync when you're back online" : `Weight saved: ${v} kg`, r.queued ? "info" : "success");
      void weight.reload();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function saveSteps() {
    const v = parseInt(stepInput, 10);
    if (!(v >= 0)) return toast("Enter a number of steps", "error");
    try {
      const r = await send({ method: "PUT", path: "/steps", body: { days: [{ date, steps: v }], source: "manual" }, key: `steps:${date}` });
      setStepInput("");
      toast(r.queued ? "Saved on this phone. It will sync when you're back online" : `${v.toLocaleString()} steps saved`, r.queued ? "info" : "success");
      void steps.reload();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function sync() {
    const r = await syncSteps();
    if (!r.ok) toast(r.reason ?? "Couldn't read steps from this phone", "info");
    else toast("Steps synced");
    void steps.reload();
  }

  const pts = weight.data?.points ?? [];
  const last7 = Array.from({ length: 7 }, (_, i) => shiftDate(date, i - 6));
  const stepsByDate = new Map((steps.data?.days ?? []).map((d) => [d.date, d.steps]));
  const currentLift = liftId ?? lifts.data?.lifts[0]?.exerciseId;

  return (
    <Screen refreshing={weight.loading} onRefresh={() => { void weight.reload(); void steps.reload(); void lifts.reload(); void summary.reload(); }}>
      <SyncStatus stale={weight.stale} />
      {summary.data ? <WeekCard s={summary.data} /> : null}
      {summary.data ? <StreaksCard s={summary.data} /> : null}

      <Card>
        <CardHeader icon="scale" color={section.progress} title="Body weight"
          subtitle={weight.data?.weeklyRate != null ? `${weight.data.weeklyRate > 0 ? "+" : ""}${weight.data.weeklyRate.toFixed(2)} kg per week` : "Trend from your weigh-ins"}
          right={weight.data?.latest ? <T variant="h2">{weight.data.latest.trend.toFixed(1)}<T variant="small"> kg</T></T> : undefined} />
        <T variant="small">{rateMessage(weight.data?.weeklyRate ?? null, weight.data?.latest?.trend, weight.data?.goal)}</T>
        {pts.length > 1 ? (
          <>
            <LineChart
              width={chartW}
              series={[{ values: pts.map((p) => p.kg), color: colors.faint, dots: true, strokeWidth: 0 }, { values: pts.map((p) => p.trend), color: section.progress, strokeWidth: 3 }]}
              labels={pts.map((p) => shortDay(p.date))}
            />
            <T variant="small" color={colors.faint}>Dots = scale weight · line = trend, which smooths out water and food</T>
          </>
        ) : (
          <T variant="small" color={colors.faint}>Your chart appears after two weigh-ins.</T>
        )}
        <Row>
          <Input style={{ flex: 1, minWidth: 140 }} placeholder="Today's weight (kg)" value={kg} onChangeText={setKg} keyboardType="decimal-pad" />
          <Button title="Save" variant="secondary" onPress={saveWeight} disabled={!kg} />
        </Row>
      </Card>

<MeasurementsCard />
      <PhotosCard />

      <Card>
        <CardHeader icon="footsteps" color={section.today} title="Steps" subtitle={`Last 7 days · goal ${(user?.profile?.stepGoal ?? 8000).toLocaleString()}`}
          right={Platform.OS === "ios" ? <Button title="Sync" icon="sync" variant="ghost" style={{ height: 34, paddingHorizontal: 8 }} onPress={sync} /> : undefined} />
        <BarChart width={chartW} values={last7.map((d) => stepsByDate.get(d) ?? 0)} labels={last7.map((d) => weekdayShort(d))} goal={user?.profile?.stepGoal ?? 8000} color={section.today} />
        <Row>
          <Input style={{ flex: 1, minWidth: 140 }} placeholder="Enter today's steps" value={stepInput} onChangeText={setStepInput} keyboardType="number-pad" />
          <Button title="Save" variant="secondary" onPress={saveSteps} disabled={!stepInput} />
        </Row>
      </Card>

      <Card>
        <CardHeader icon="trending-up" color={section.progress} title="Strength" subtitle="Estimated 1-rep max per lift"
          right={currentLift ? <Button title="History" variant="ghost" style={{ height: 32, paddingHorizontal: 6 }} onPress={() => router.push(`/exercise/${currentLift}`)} /> : undefined} />
        {lifts.data?.lifts.length ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <Chips options={lifts.data.lifts.slice(0, 10).map((l) => ({ label: l.name, value: l.exerciseId }))} value={currentLift} onChange={setLiftId} wrap={false} />
            </ScrollView>
            {liftPoints.length === 1 ? (
              <T variant="small">Your trend line appears after a second session of this lift. Latest: <T variant="small" color={colors.text}>{liftPoints[0].e1rm} kg</T></T>
            ) : liftPoints.length > 1 ? (
              <>
                <LineChart width={chartW} series={[{ values: liftPoints.map((p) => p.e1rm), color: section.progress, dots: true, strokeWidth: 3 }]} labels={liftPoints.map((p) => shortDay(p.date))} unit="" />
                <T variant="small">Latest: <T variant="small" color={colors.text}>{liftPoints.at(-1)!.e1rm} kg</T>
                  {liftPoints.at(-1)!.topSet ? ` (${liftPoints.at(-1)!.topSet!.weight} kg × ${liftPoints.at(-1)!.topSet!.reps})` : ""}</T>
              </>
            ) : null}
          </>
        ) : <EmptyState icon="trending-up" title="No lifts tracked yet" text="Finish a workout and your estimated 1-rep max for each lift will be charted here." />}
      </Card>

      <VolumeCard date={date} />

      <Card onPress={() => router.push("/friends")} accessibilityLabel="Friends and trainer: leaderboard, invite code, your trainer">
        <CardHeader icon="people" color={section.progress} title="Friends & trainer" subtitle="This week's leaderboard, your invite code, trainer mode"
          right={<Ionicons name="chevron-forward" size={18} color={colors.faint} />} />
      </Card>

      <Card tint={section.coach} onPress={() => router.push("/review")} accessibilityLabel="Weekly review: your week in numbers and the one change for next week">
        <CardHeader icon="sparkles" color={section.coach} title="Weekly review" subtitle="Your week in numbers, and the one change for next week"
          right={<Ionicons name="chevron-forward" size={18} color={colors.faint} />} />
      </Card>

      <Card>
        <Row style={{ gap: 12 }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }}>
            <T variant="h2" color={colors.primary}>{(user?.name ?? "?").trim().charAt(0).toUpperCase()}</T>
          </View>
          <View style={{ flex: 1 }}>
            <T variant="h3">{user?.name}</T>
            <T variant="small" numberOfLines={1}>{user?.email}</T>
          </View>
        </Row>
        <View style={{ marginTop: 4 }}>
          <ListRow first icon="create-outline" label="Edit profile & plan" detail="Goal, diet, training days, program" onPress={() => router.push("/onboarding")} />
          <ListRow icon="fitness-outline" label="Health apps" detail="Health Connect or Apple Health: steps, sleep, heart rate" onPress={() => router.push("/health")} />
          {remindersSupported ? <ListRow icon="notifications-outline" label="Reminders" detail="Check-in, meals, water, workouts, rest timer" onPress={() => router.push("/reminders")} /> : null}
          <ListRow icon="lock-closed-outline" label="Change password" onPress={() => router.push("/change-password")} />
          {user?.aiConsent ? <ListRow icon="chatbubbles-outline" label="Stop sharing my data with the AI coach" onPress={revokeAi} /> : null}
          {user?.photoConsent ? <ListRow icon="camera-outline" label="Stop sending food photos for recognition" onPress={revokePhoto} /> : null}
          <ListRow icon="log-out-outline" label="Log out" onPress={confirmLogout} />
          <ListRow icon="phone-portrait-outline" label="Log out of all devices" detail="If you lost a phone" onPress={confirmLogoutEverywhere} />
        </View>
      </Card>

      <Card>
        <CardHeader icon="help-buoy" color={colors.accent} title="Help & legal" />
        <View style={{ marginTop: 4 }}>
          <ListRow first icon="compass-outline" label="Take the app tour again" onPress={() => router.push("/tour?replay=1")} />
          {user?.isAdmin ? <ListRow icon="shield-checkmark-outline" label="Food review" detail="Check foods and reports" onPress={() => router.push("/admin/foods")} /> : null}
          {SUPPORT_EMAIL ? <ListRow icon="mail-outline" label="Contact support" detail={SUPPORT_EMAIL} onPress={() => openUrl(`mailto:${SUPPORT_EMAIL}`)} /> : null}
          {PRIVACY_URL ? <ListRow icon="shield-checkmark-outline" label="Privacy policy" onPress={() => openUrl(PRIVACY_URL)} /> : null}
          {TERMS_URL ? <ListRow icon="document-text-outline" label="Terms of use" onPress={() => openUrl(TERMS_URL)} /> : null}
          <ListRow danger icon="trash-outline" label="Delete account" detail="Permanently erases all your data" onPress={() => router.push("/delete-account")} />
        </View>
        <T variant="small" color={colors.faint}>{HEALTH_NOTICE}</T>
      </Card>
    </Screen>
  );
}
