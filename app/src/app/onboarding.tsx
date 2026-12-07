import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable } from "react-native";
import { Button, Card, CardHeader, Chips, Input, Loading, Screen, T } from "@/components/ui";
import { api, type Profile, type User } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import type { ProgramInfo } from "./programs";
import { useAuth } from "@/lib/auth";
import { localDate } from "@/lib/date";
import { HEALTH_NOTICE } from "@/lib/legal";
import { colors, section } from "@/lib/theme";
import { useToast } from "@/lib/toast";

type Equip = ProgramInfo["equipment"];
const LEVELS = ["beginner", "intermediate", "advanced"];

/** The program that best fits: right equipment, days closest to what they can train, level not above theirs. */
function recommendProgram(programs: ProgramInfo[], equipment: Equip, experience?: string, days?: number) {
  const level = LEVELS.indexOf(experience ?? "beginner");
  const fit = programs.filter((p) => p.equipment === equipment);
  const pool = fit.length ? fit : programs;
  const score = (p: ProgramInfo) => Math.abs(p.daysPerWeek - (days ?? 3)) * 2 + (LEVELS.indexOf(p.level) > level ? 3 : 0) + Math.abs(LEVELS.indexOf(p.level) - level) * 0.5
    + (p.focus === "Glutes & legs" || p.focus === "Body-part split" || p.focus === "Sports & athletic" ? 1 : 0);
  return [...pool].sort((a, b) => score(a) - score(b))[0]?.id;
}

/** Waits for the account to load, so an existing profile fills the form instead of the defaults. */
export default function Onboarding() {
  const { user } = useAuth();
  if (!user) return <Loading />;
  return <OnboardingForm user={user} />;
}

function OnboardingForm({ user }: { user: User }) {
  const toast = useToast();
  const { setUser } = useAuth();
  const p = user.profile ?? {};
  const [form, setForm] = useState<Profile>({ goal: "maintain", activityLevel: "light", experience: "beginner", diet: "veg", trainingDaysPerWeek: 3, ...p });
  const [birthYear, setBirthYear] = useState(p.birthYear ? String(p.birthYear) : "");
  const [height, setHeight] = useState(p.heightCm ? String(p.heightCm) : "");
  const [weight, setWeight] = useState(p.weightKg ? String(p.weightKg) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsNotice = !user.disclaimerAccepted;
  const [accepted, setAccepted] = useState(false);

  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setForm((f) => ({ ...f, [k]: v }));
  const programs = useApi<{ programs: ProgramInfo[] }>("/programs").data?.programs ?? [];
  const [equipment, setEquipment] = useState<Equip>(() => "gym");
  const chosen = programs.find((pr) => pr.id === form.programId);
  const programId = form.programId ?? (programs.length ? recommendProgram(programs, equipment, form.experience, form.trainingDaysPerWeek) : p.programId) ?? "beginner_ab";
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
      toast(needsNotice ? "Your plan is ready" : "Profile saved. Targets updated");
      router.replace("/(tabs)");
    } catch (e) {
      setError((e as Error).message);
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <T color={colors.muted}>This sets your calorie, protein and recovery targets. You can change it any time.</T>

      <Card>
        <CardHeader icon="person" color={colors.accent} title="About you" subtitle="For your calorie and protein targets" />
        <T variant="label">Sex (for calorie formula)</T>
        <Chips options={[{ label: "Male", value: "male" }, { label: "Female", value: "female" }]} value={form.sex} onChange={(v) => set("sex", v as Profile["sex"])} />
        <Input label="Birth year" value={birthYear} onChangeText={setBirthYear} keyboardType="number-pad" placeholder="2000" maxLength={4} />
        <Input label="Height (cm)" value={height} onChangeText={setHeight} keyboardType="number-pad" placeholder="172" maxLength={3} />
        <Input label="Weight (kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder="72.5" maxLength={5} />
      </Card>

      <Card>
        <CardHeader icon="flag" color={colors.primary} title="Goal" />
        <Chips options={[{ label: "Lose fat", value: "cut" }, { label: "Maintain / recomp", value: "maintain" }, { label: "Build muscle", value: "bulk" }]} value={form.goal} onChange={(v) => set("goal", v as Profile["goal"])} />
        <T variant="label">Daily activity outside the gym</T>
        <Chips
          options={[{ label: "Desk job", value: "sedentary" }, { label: "Lightly active", value: "light" }, { label: "Active", value: "moderate" }, { label: "Very active", value: "very" }]}
          value={form.activityLevel} onChange={(v) => set("activityLevel", v as Profile["activityLevel"])}
        />
      </Card>

      <Card>
        <CardHeader icon="restaurant" color={section.food} title="Diet" subtitle="Food search shows matching foods first" />
        <Chips
          options={[{ label: "Vegetarian", value: "veg" }, { label: "Eggetarian", value: "eggetarian" }, { label: "Non-veg", value: "nonveg" }, { label: "Jain", value: "jain" }]}
          value={form.diet} onChange={(v) => set("diet", v as Profile["diet"])}
        />
      </Card>

      <Card>
        <CardHeader icon="barbell" color={section.train} title="Training" />
        <T variant="label">Experience</T>
        <Chips
          options={[{ label: "< 1 year", value: "beginner" }, { label: "1-3 years", value: "intermediate" }, { label: "3+ years", value: "advanced" }]}
          value={form.experience} onChange={(v) => setForm((f) => ({ ...f, experience: v as Profile["experience"], programId: undefined }))}
        />
        <T variant="label">Days per week you can train</T>
        <Chips options={[2, 3, 4, 5, 6].map((d) => ({ label: String(d), value: d }))} value={form.trainingDaysPerWeek} onChange={(v) => setForm((f) => ({ ...f, trainingDaysPerWeek: v, programId: undefined }))} />
        <T variant="label">Where do you train?</T>
        <Chips options={[{ label: "Gym", value: "gym" }, { label: "Home, dumbbells", value: "dumbbells" }, { label: "Home, no equipment", value: "bodyweight" }]}
          value={chosen?.equipment ?? equipment} onChange={(v) => { setEquipment(v as Equip); setForm((f) => ({ ...f, programId: undefined })); }} />
        <T variant="label">Program (the best fit is selected)</T>
        <Chips options={programs.filter((pr) => pr.equipment === (chosen?.equipment ?? equipment)).map((pr) => ({ label: `${pr.name} · ${pr.daysPerWeek} days`, value: pr.id }))}
          value={programId} onChange={(v) => set("programId", v)} />
        {programs.find((pr) => pr.id === programId) ? <T variant="small">{programs.find((pr) => pr.id === programId)!.description}</T> : null}
      </Card>

      {needsNotice ? (
        <Card>
          <CardHeader icon="medkit" color={colors.danger} title="Health notice" />
          <T variant="small">{HEALTH_NOTICE}</T>
          <Pressable onPress={() => setAccepted((a) => !a)} style={{ flexDirection: "row", alignItems: "center", gap: 10 }} accessibilityRole="checkbox" accessibilityState={{ checked: accepted }}>
            <Ionicons name={accepted ? "checkbox" : "square-outline"} size={24} color={accepted ? colors.primary : colors.muted} />
            <T style={{ flex: 1 }}>I understand and I&apos;m at least 18 years old</T>
          </Pressable>
        </Card>
      ) : null}

      {error ? <T color={colors.danger}>{error}</T> : null}
      <Button title="Build my plan" icon="sparkles" onPress={save} loading={busy} disabled={!valid || (needsNotice && !accepted)} />
    </Screen>
  );
}
