import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Button, Card, CardHeader, Chips, Loading, Row, Screen, T } from "@/components/ui";
import { api, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { localDate } from "@/lib/date";
import { useExercises } from "@/lib/exercises";
import { colors, section } from "@/lib/theme";
import { useToast } from "@/lib/toast";
import { useApi } from "@/lib/useApi";

export interface ProgramInfo {
  id: string; name: string; level: string; daysPerWeek: number; description: string; equipment: "gym" | "dumbbells" | "bodyweight"; focus: string;
  days: { name: string; exercises: { id: string; sets: number; repMin: number; repMax: number }[] }[];
}
export const EQUIPMENT_FILTERS = [
  { label: "All", value: "all" },
  { label: "Gym", value: "gym" },
  { label: "Dumbbells", value: "dumbbells" },
  { label: "No equipment", value: "bodyweight" },
];
const LEVEL: Record<string, string> = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };

/** Every built-in program, and a way to switch to one. */
export default function Programs() {
  const toast = useToast();
  const { user, setUser } = useAuth();
  const { data, error, reload } = useApi<{ programs: ProgramInfo[] }>("/programs");
  const { byId } = useExercises();
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (!data) return <Loading error={error} onRetry={reload} />;
  const current = user?.profile?.programId;
  const list = data.programs.filter((p) => filter === "all" || p.equipment === filter);

  async function choose(p: ProgramInfo) {
    if (!user?.profile) return;
    setBusy(p.id);
    try {
      const { user: updated } = await api<{ user: User }>("PUT", "/profile", { ...user.profile, programId: p.id, trainingDaysPerWeek: Math.min(7, Math.max(2, p.daysPerWeek)), date: localDate() });
      setUser(updated);
      toast(`Switched to ${p.name}`);
      router.back();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      <Card tint={section.train} onPress={() => router.push("/plan-builder")} accessibilityLabel="Build a plan from your answers">
        <CardHeader icon="sparkles" color={section.train} title="Build my own plan" subtitle="Answer 4 questions; get a plan for your days and equipment"
          right={<Ionicons name="chevron-forward" size={18} color={colors.faint} />} />
      </Card>
      <Chips options={EQUIPMENT_FILTERS} value={filter} onChange={setFilter} />
      {list.map((p) => {
        const isCurrent = p.id === current;
        const expanded = open === p.id;
        return (
          <Card key={p.id} style={isCurrent ? { borderColor: section.train } : undefined}>
            <CardHeader icon={p.equipment === "bodyweight" ? "home" : p.equipment === "dumbbells" ? "barbell-outline" : "barbell"} color={section.train} title={p.name}
              subtitle={`${p.daysPerWeek} days · ${LEVEL[p.level] ?? p.level} · ${p.focus}`}
              right={isCurrent ? <T variant="small" color={section.train} style={{ fontWeight: "700" }}>Current</T> : undefined} />
            <T variant="small">{p.description}</T>
            {expanded ? p.days.map((d) => (
              <View key={d.name} style={{ gap: 2, paddingTop: 6 }}>
                <T style={{ fontWeight: "700" }}>{d.name}</T>
                {d.exercises.map((e, i) => (
                  <Row key={i} style={{ justifyContent: "space-between" }}>
                    <T variant="small" color={colors.text} numberOfLines={1} style={{ flex: 1 }}>{byId(e.id)?.name ?? e.id}</T>
                    <T variant="small">{e.sets} × {e.repMin === e.repMax ? e.repMin : `${e.repMin}-${e.repMax}`}</T>
                  </Row>
                ))}
              </View>
            )) : null}
            <Row>
              <View style={{ flex: 1 }}><Button title={expanded ? "Hide sessions" : "See sessions"} variant="ghost" onPress={() => setOpen(expanded ? null : p.id)} /></View>
              {!isCurrent ? <View style={{ flex: 1 }}><Button title="Use this" variant="secondary" loading={busy === p.id} onPress={() => void choose(p)} /></View> : null}
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
