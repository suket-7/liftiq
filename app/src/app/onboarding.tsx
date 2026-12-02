import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable } from "react-native";
import { Button, Card, Chips, Input, Screen, T } from "@/components/ui";
import { api, type Profile, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { localDate } from "@/lib/date";
import { HEALTH_NOTICE } from "@/lib/legal";
import { colors } from "@/lib/theme";

const PROGRAMS = [
  { id: "beginner_ab", label: "Beginner A/B · 3 days", days: 3, level: "beginner" },
  { id: "full_body_3", label: "Full Body · 3 days", days: 3, level: "intermediate" },
  { id: "upper_lower_4", label: "Upper/Lower · 4 days", days: 4, level: "intermediate" },
  { id: "ppl_6", label: "Push/Pull/Legs · 6 days", days: 6, level: "advanced" },
];

function recommendProgram(experience?: string, days?: number) {
  if (experience === "beginner") return "beginner_ab";
  if ((days ?? 3) >= 6 && experience === "advanced") return "ppl_6";
  if ((days ?? 3) >= 4) return "upper_lower_4";
  return "full_body_3";
}

export default function Onboarding() {
  const { user, setUser } = useAuth();
  const p = user?.profile ?? {};
  const [form, setForm] = useState<Profile>({ goal: "maintain", activityLevel: "light", experience: "beginner", diet: "veg", trainingDaysPerWeek: 3, ...p });
  const [birthYear, setBirthYear] = useState(p.birthYear ? String(p.birthYear) : "");
  const [height, setHeight] = useState(p.heightCm ? String(p.heightCm) : "");
  const [weight, setWeight] = useState(p.weightKg ? String(p.weightKg) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsNotice = !user?.disclaimerAccepted;
  const [accepted, setAccepted] = useState(false);

  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setForm((f) => ({ ...f, [k]: v }));
  const programId = form.programId ?? recommendProgram(form.experience, form.trainingDaysPerWeek);
  const valid = useMemo(() => form.sex && +birthYear > 1930 && +height > 100 && +weight > 30, [form.sex, birthYear, height, weight]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const { user: updated } = await api<{ user: User }>("PUT", "/profile", {
        ...form, programId, date: localDate(), ...(needsNotice ? { acceptDisclaimer: true } : {}),
        birthYear: Number(birthYear), heightCm: Number(height), weightKg: Number(weight.replace(",", ".")),
      });
      setUser(updated);
      router.replace("/(tabs)");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <T color={colors.muted}>This sets your calorie, protein and recovery targets. You can change it any time.</T>

      <Card>
        <T variant="h3">About you</T>
        <T variant="label">Sex (for calorie formula)</T>
        <Chips options={[{ label: "Male", value: "male" }, { label: "Female", value: "female" }]} value={form.sex} onChange={(v) => set("sex", v as Profile["sex"])} />
        <Input label="Birth year" value={birthYear} onChangeText={setBirthYear} keyboardType="number-pad" placeholder="2000" maxLength={4} />
        <Input label="Height (cm)" value={height} onChangeText={setHeight} keyboardType="number-pad" placeholder="172" maxLength={3} />
        <Input label="Weight (kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder="72.5" maxLength={5} />
      </Card>

      <Card>
        <T variant="h3">Goal</T>
        <Chips options={[{ label: "Lose fat", value: "cut" }, { label: "Maintain / recomp", value: "maintain" }, { label: "Build muscle", value: "bulk" }]} value={form.goal} onChange={(v) => set("goal", v as Profile["goal"])} />
        <T variant="label">Daily activity outside the gym</T>
        <Chips
          options={[{ label: "Desk job", value: "sedentary" }, { label: "Lightly active", value: "light" }, { label: "Active", value: "moderate" }, { label: "Very active", value: "very" }]}
          value={form.activityLevel} onChange={(v) => set("activityLevel", v as Profile["activityLevel"])}
        />
      </Card>

      <Card>
        <T variant="h3">Diet</T>
        <Chips
          options={[{ label: "Vegetarian", value: "veg" }, { label: "Eggetarian", value: "eggetarian" }, { label: "Non-veg", value: "nonveg" }, { label: "Jain", value: "jain" }]}
          value={form.diet} onChange={(v) => set("diet", v as Profile["diet"])}
        />
      </Card>

      <Card>
        <T variant="h3">Training</T>
        <T variant="label">Experience</T>
        <Chips
          options={[{ label: "< 1 year", value: "beginner" }, { label: "1-3 years", value: "intermediate" }, { label: "3+ years", value: "advanced" }]}
          value={form.experience} onChange={(v) => setForm((f) => ({ ...f, experience: v as Profile["experience"], programId: undefined }))}
        />
        <T variant="label">Days per week you can train</T>
        <Chips options={[2, 3, 4, 5, 6].map((d) => ({ label: String(d), value: d }))} value={form.trainingDaysPerWeek} onChange={(v) => setForm((f) => ({ ...f, trainingDaysPerWeek: v, programId: undefined }))} />
        <T variant="label">Program (recommended one is selected)</T>
        <Chips options={PROGRAMS.map((pr) => ({ label: pr.label, value: pr.id }))} value={programId} onChange={(v) => set("programId", v)} />
      </Card>

      {needsNotice ? (
        <Card>
          <T variant="h3">Health notice</T>
          <T variant="small">{HEALTH_NOTICE}</T>
          <Pressable onPress={() => setAccepted((a) => !a)} style={{ flexDirection: "row", alignItems: "center", gap: 10 }} accessibilityRole="checkbox" accessibilityState={{ checked: accepted }}>
            <Ionicons name={accepted ? "checkbox" : "square-outline"} size={24} color={accepted ? colors.primary : colors.muted} />
            <T style={{ flex: 1 }}>I understand and I&apos;m at least 13 years old</T>
          </Pressable>
        </Card>
      ) : null}

      {error ? <T color={colors.danger}>{error}</T> : null}
      <Button title="Build my plan" onPress={save} loading={busy} disabled={!valid || (needsNotice && !accepted)} />
    </Screen>
  );
}
