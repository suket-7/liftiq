import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState, type ComponentProps } from "react";
import { Alert, Pressable, View } from "react-native";
import { Button, Card, CardHeader, Chips, EmptyState, IconButton, Input, Loading, Row, Screen, SectionHeader, Stepper, T } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { localDate, prettyDate } from "@/lib/date";
import { haptic } from "@/lib/haptics";
import { colors } from "@/lib/theme";
import { useToast } from "@/lib/toast";
import { useApi } from "@/lib/useApi";

type IconName = ComponentProps<typeof Ionicons>["name"];
interface Activity { id: string; name: string; icon: string; met: [number, number, number]; distance?: boolean }
interface Session { _id: string; date: string; activity: string; minutes: number; intensity: "easy" | "moderate" | "hard"; distanceKm?: number; kcal: number }
const INTENSITY = [
  { value: "easy" as const, label: "Easy", hint: "You could chat easily" },
  { value: "moderate" as const, label: "Moderate", hint: "Breathing harder, can still talk" },
  { value: "hard" as const, label: "Hard", hint: "Only a few words at a time" },
];
const CARDIO = colors.accent;

/** Log a run, a game of cricket, a yoga class… and see the last week. */
export default function Cardio() {
  const toast = useToast();
  const { user } = useAuth();
  const date = localDate();
  const [activities, setActivities] = useState<Activity[] | null>(null);
  const week = useApi<{ sessions: Session[]; minutes: number; kcal: number }>(`/cardio?date=${date}&days=7`);
  const [activity, setActivity] = useState("walking");
  const [minutes, setMinutes] = useState(30);
  const [intensity, setIntensity] = useState<"easy" | "moderate" | "hard">("moderate");
  const [distance, setDistance] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { api<{ activities: Activity[] }>("GET", "/activities").then((r) => setActivities(r.activities)).catch(() => {}); }, []);
  if (!activities) return <Loading />;
  const a = activities.find((x) => x.id === activity) ?? activities[0];
  const kg = user?.profile?.weightKg ?? 70;
  const estimate = Math.round(a.met[INTENSITY.findIndex((i) => i.value === intensity)] * kg * (minutes / 60));
  const name = (id: string) => activities.find((x) => x.id === id)?.name ?? id;

  async function save() {
    setSaving(true);
    try {
      const km = Number(distance.replace(",", "."));
      await api("POST", "/cardio", { date, activity, minutes, intensity, ...(a.distance && km > 0 ? { distanceKm: km } : {}) });
      toast(`${a.name} logged · about ${estimate} kcal`);
      setDistance("");
      void week.reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  function remove(s: Session) {
    Alert.alert(`Delete this ${name(s.activity).toLowerCase()} session?`, undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => { await api("DELETE", `/cardio/${s._id}`).catch(() => {}); void week.reload(); } },
    ]);
  }

  return (
    <Screen>
      <Card>
        <CardHeader icon="heart" color={CARDIO} title="What did you do?" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {activities.map((x) => {
            const on = x.id === activity;
            return (
              <Pressable key={x.id} onPress={() => { haptic.select(); setActivity(x.id); }} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={x.name}
                style={{ flexBasis: "30%", flexGrow: 1, alignItems: "center", gap: 4, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 14, borderWidth: 1, borderColor: on ? CARDIO : colors.border, backgroundColor: on ? CARDIO + "22" : colors.cardAlt }}>
                <Ionicons name={x.icon as IconName} size={20} color={on ? CARDIO : colors.muted} />
                <T variant="small" color={on ? colors.text : colors.muted} numberOfLines={1} style={{ fontWeight: on ? "700" : "500" }}>{x.name}</T>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Card>
        <CardHeader icon="time" color={CARDIO} title="How long?" />
        <Stepper value={minutes} onChange={setMinutes} step={5} min={5} max={600} label="minutes" format={(n) => `${n} min`} />
        <Chips options={[15, 30, 45, 60, 90].map((n) => ({ label: `${n} min`, value: n }))} value={minutes} onChange={setMinutes} />
        <T variant="label">How hard?</T>
        <Chips options={INTENSITY.map((i) => ({ label: i.label, value: i.value }))} value={intensity} onChange={setIntensity} />
        <T variant="small">{INTENSITY.find((i) => i.value === intensity)!.hint}</T>
        {a.distance ? <Input label="Distance (km, optional)" value={distance} onChangeText={setDistance} keyboardType="decimal-pad" placeholder="e.g. 5" /> : null}
        <View style={{ padding: 12, borderRadius: 14, backgroundColor: colors.cardAlt }}>
          <T variant="small">Estimated burn</T>
          <T variant="h2">≈ {estimate} kcal</T>
          <T variant="small" color={colors.faint}>A rough estimate from the activity, effort, time and your weight. Your calorie target already adjusts from your real results.</T>
        </View>
        <Button title={`Log ${a.name.toLowerCase()}`} icon="checkmark" onPress={save} loading={saving} />
      </Card>

      <SectionHeader title={week.data ? `Last 7 days · ${week.data.minutes} min · ${week.data.kcal.toLocaleString()} kcal` : "Last 7 days"} icon="time" />
      {week.data?.sessions.length ? (
        <Card>
          {week.data.sessions.map((s, i) => (
            <Row key={s._id} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
              <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: CARDIO + "22", alignItems: "center", justifyContent: "center" }}>
                <Ionicons name={(activities.find((x) => x.id === s.activity)?.icon ?? "heart") as IconName} size={18} color={CARDIO} />
              </View>
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: "600" }}>{name(s.activity)}</T>
                <T variant="small">{prettyDate(s.date)} · {s.minutes} min · {s.intensity}{s.distanceKm ? ` · ${s.distanceKm} km` : ""} · {s.kcal} kcal</T>
              </View>
              <IconButton icon="trash-outline" label={`Delete ${name(s.activity)} on ${prettyDate(s.date)}`} color={colors.faint} size={18} onPress={() => remove(s)} />
            </Row>
          ))}
        </Card>
      ) : <Card><EmptyState icon="walk-outline" title="Nothing logged this week" text="Walks, runs, sports and yoga all count." /></Card>}
      <T variant="small" color={colors.faint}>Steps from your phone are counted separately on the Progress tab.</T>
    </Screen>
  );
}
