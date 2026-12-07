import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, useWindowDimensions } from "react-native";
import { BarChart, Button, Card, Chips, Input, LineChart, Row, Screen, T } from "@/components/ui";
import { api, type User, type WeightPoint } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { HEALTH_NOTICE, openUrl, PRIVACY_URL, SUPPORT_EMAIL, TERMS_URL } from "@/lib/legal";
import { localDate, shortDay, shiftDate } from "@/lib/date";
import { syncSteps } from "@/lib/steps";
import { colors } from "@/lib/theme";
import { useApi } from "@/lib/useApi";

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
  const { user, logout, setUser } = useAuth();

  function revokeAi() {
    api<{ user: User }>("PUT", "/me/ai-consent", { consent: false })
      .then((r) => { setUser(r.user); Alert.alert("Done", "The AI coach will ask again before it reads your data."); })
      .catch((e: Error) => Alert.alert("Couldn't save", e.message));
  }
  function revokePhoto() {
    api<{ user: User }>("PUT", "/me/photo-consent", { consent: false })
      .then((r) => { setUser(r.user); Alert.alert("Done", "Photo logging will ask again before it sends a photo."); })
      .catch((e: Error) => Alert.alert("Couldn't save", e.message));
  }
  const weight = useApi<WeightResponse>(`/weight?date=${date}&days=60`);
  const steps = useApi<{ days: { date: string; steps: number }[] }>(`/steps?date=${date}`);
  const lifts = useApi<{ lifts: Lift[] }>("/stats/lifts");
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
    if (!(v > 30 && v < 250)) return Alert.alert("Enter your weight in kg");
    await api("PUT", "/weight", { date, kg: v });
    setKg("");
    void weight.reload();
  }

  async function saveSteps() {
    const v = parseInt(stepInput, 10);
    if (!(v >= 0)) return;
    await api("PUT", "/steps", { days: [{ date, steps: v }], source: "manual" });
    setStepInput("");
    void steps.reload();
  }

  async function sync() {
    const r = await syncSteps();
    if (!r.ok) Alert.alert("Steps", r.reason);
    void steps.reload();
  }

  const pts = weight.data?.points ?? [];
  const last7 = Array.from({ length: 7 }, (_, i) => shiftDate(date, i - 6));
  const stepsByDate = new Map((steps.data?.days ?? []).map((d) => [d.date, d.steps]));
  const currentLift = liftId ?? lifts.data?.lifts[0]?.exerciseId;

  return (
    <Screen refreshing={weight.loading} onRefresh={() => { void weight.reload(); void steps.reload(); void lifts.reload(); }}>
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <T variant="h3">Body weight</T>
          {weight.data?.latest ? <T variant="h3">{weight.data.latest.trend} kg</T> : null}
        </Row>
        {weight.data?.weeklyRate != null ? <T color={colors.text}>{weight.data.weeklyRate > 0 ? "+" : ""}{weight.data.weeklyRate} kg/week</T> : null}
        <T variant="small">{rateMessage(weight.data?.weeklyRate ?? null, weight.data?.latest?.trend, weight.data?.goal)}</T>
        {pts.length > 1 ? (
          <>
            <LineChart
              width={chartW}
              series={[{ values: pts.map((p) => p.kg), color: colors.faint, dots: true, strokeWidth: 0 }, { values: pts.map((p) => p.trend), color: colors.primary, strokeWidth: 3 }]}
              labels={pts.map((p) => shortDay(p.date))}
            />
            <T variant="small">Dots = scale weight · Line = trend (smooths out water and food)</T>
          </>
        ) : null}
        <Row>
          <Input style={{ flex: 1, minWidth: 140 }} placeholder="Today's weight (kg)" value={kg} onChangeText={setKg} keyboardType="decimal-pad" />
          <Button title="Save" onPress={saveWeight} />
        </Row>
      </Card>

      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <T variant="h3">Steps · last 7 days</T>
          {Platform.OS === "ios" ? <Button title="Sync" variant="secondary" style={{ height: 36 }} onPress={sync} /> : null}
        </Row>
        <BarChart width={chartW} values={last7.map((d) => stepsByDate.get(d) ?? 0)} labels={last7.map((d) => shortDay(d).split(" ")[0])} goal={user?.profile?.stepGoal ?? 8000} />
        <Row>
          <Input style={{ flex: 1, minWidth: 140 }} placeholder="Enter today's steps" value={stepInput} onChangeText={setStepInput} keyboardType="number-pad" />
          <Button title="Save" variant="secondary" onPress={saveSteps} />
        </Row>
      </Card>

      <Card>
        <T variant="h3">Strength</T>
        {lifts.data?.lifts.length ? (
          <>
            <Chips options={lifts.data.lifts.slice(0, 8).map((l) => ({ label: l.name, value: l.exerciseId }))} value={currentLift} onChange={setLiftId} />
            {liftPoints.length ? (
              <>
                <LineChart width={chartW} series={[{ values: liftPoints.map((p) => p.e1rm), color: colors.accent, dots: true }]} labels={liftPoints.map((p) => shortDay(p.date))} unit="" />
                <T variant="small">Estimated 1-rep max (kg) from your best set each session. Latest: {liftPoints.at(-1)!.e1rm} kg
                  {liftPoints.at(-1)!.topSet ? ` (${liftPoints.at(-1)!.topSet!.weight} kg × ${liftPoints.at(-1)!.topSet!.reps})` : ""}</T>
              </>
            ) : null}
          </>
        ) : <T variant="small">Finish a workout to start tracking strength.</T>}
      </Card>

      <Card>
        <T variant="h3">Account</T>
        <T variant="small">{user?.name} · {user?.email}</T>
        <Button title="Edit profile & plan" variant="secondary" onPress={() => router.push("/onboarding")} />
        {user?.aiConsent ? (
          <Button title="Stop sharing my data with the AI coach" variant="secondary" onPress={revokeAi} />
        ) : null}
        {user?.photoConsent ? (
          <Button title="Stop sending food photos for recognition" variant="secondary" onPress={revokePhoto} />
        ) : null}
        <Button title="Log out" variant="danger" onPress={() => void logout().then(() => router.replace("/login"))} />
      </Card>

      <Card>
        <T variant="h3">Help & legal</T>
        <T variant="small">{HEALTH_NOTICE}</T>
        {PRIVACY_URL ? <Button title="Privacy policy" variant="ghost" onPress={() => openUrl(PRIVACY_URL)} /> : null}
        {TERMS_URL ? <Button title="Terms of use" variant="ghost" onPress={() => openUrl(TERMS_URL)} /> : null}
        {SUPPORT_EMAIL ? <Button title="Contact support" variant="ghost" onPress={() => openUrl(`mailto:${SUPPORT_EMAIL}`)} /> : null}
        <Button title="Delete account" variant="danger" onPress={() => router.push("/delete-account")} />
      </Card>
    </Screen>
  );
}
