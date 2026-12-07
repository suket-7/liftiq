import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Button, Card, CardHeader, Chips, Row, Screen, T } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { colors, section } from "@/lib/theme";
import { useToast } from "@/lib/toast";

interface Plan { name: string; days: { name: string; exercises: { exerciseId: string; name: string; sets: number; repMin: number; repMax: number }[] }[] }

/** Builds a weekly plan from four answers and saves it to My workouts. */
export default function PlanBuilder() {
  const toast = useToast();
  const { user } = useAuth();
  const [days, setDays] = useState(user?.profile?.trainingDaysPerWeek && user.profile.trainingDaysPerWeek <= 6 ? user.profile.trainingDaysPerWeek : 3);
  const [equipment, setEquipment] = useState<"gym" | "dumbbells" | "bodyweight">("gym");
  const [focus, setFocus] = useState<"balanced" | "upper" | "glutes" | "strength">("balanced");
  const [level, setLevel] = useState<"beginner" | "intermediate" | "advanced">(user?.profile?.experience ?? "intermediate");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState<"preview" | "save" | null>(null);

  const answers = { days, equipment, focus, level };
  async function run(save: boolean) {
    setBusy(save ? "save" : "preview");
    try {
      const r = await api<{ plan: Plan }>("POST", "/programs/generate", { ...answers, save });
      setPlan(r.plan);
      if (save) {
        toast(`Saved ${r.plan.days.length} workouts to My workouts`);
        router.dismissTo("/(tabs)/train");
      }
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }
  // Answers changed after a preview: the preview no longer matches.
  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPlan(null); };

  return (
    <Screen>
      <Card>
        <CardHeader icon="calendar" color={section.train} title="Days a week" />
        <Chips options={[2, 3, 4, 5, 6].map((n) => ({ label: String(n), value: n }))} value={days} onChange={change(setDays)} />
        <CardHeader icon="barbell" color={section.train} title="Where do you train?" />
        <Chips options={[{ label: "Gym", value: "gym" }, { label: "Dumbbells only", value: "dumbbells" }, { label: "No equipment", value: "bodyweight" }]} value={equipment} onChange={change(setEquipment)} />
        <CardHeader icon="flag" color={section.train} title="Focus" />
        <Chips options={[{ label: "Balanced", value: "balanced" }, { label: "Upper body", value: "upper" }, { label: "Glutes & legs", value: "glutes" }, { label: "Strength", value: "strength" }]} value={focus} onChange={change(setFocus)} />
        <CardHeader icon="school" color={section.train} title="Experience" />
        <Chips options={[{ label: "Under 1 year", value: "beginner" }, { label: "1-3 years", value: "intermediate" }, { label: "3+ years", value: "advanced" }]} value={level} onChange={change(setLevel)} />
        <Button title={plan ? "Rebuild" : "Show my plan"} icon="sparkles" variant={plan ? "secondary" : "primary"} onPress={() => void run(false)} loading={busy === "preview"} />
      </Card>

      {plan ? (
        <>
          {plan.days.map((d) => (
            <Card key={d.name}>
              <CardHeader icon="barbell" color={section.train} title={d.name} subtitle={`${d.exercises.length} exercises`} />
              {d.exercises.map((e, i) => (
                <Row key={i} style={{ justifyContent: "space-between" }}>
                  <T variant="small" color={colors.text} numberOfLines={1} style={{ flex: 1 }}>{e.name}</T>
                  <T variant="small">{e.sets} × {e.repMin}-{e.repMax}{e.exerciseId === "plank" || e.exerciseId === "mountain_climber" ? " s" : ""}</T>
                </Row>
              ))}
            </Card>
          ))}
          {equipment !== "gym" && plan.days.some((d) => d.exercises.some((e) => e.exerciseId === "pull_up" || e.exerciseId === "chin_up")) ? (
            <T variant="small" color={colors.warn}>Pull-ups need a bar (a doorframe one works). Without one, swap them for an exercise you can do.</T>
          ) : null}
          <View style={{ gap: 8 }}>
            <Button title="Save to My workouts" icon="bookmark" onPress={() => void run(true)} loading={busy === "save"} />
            <T variant="small" color={colors.faint}>Saving replaces a plan you built here before. You can edit each workout afterwards, and LiftIQ suggests weights from your history.</T>
          </View>
        </>
      ) : null}
    </Screen>
  );
}
