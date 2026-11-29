import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable } from "react-native";
import { Button, Card, Rating, Row, Screen, T } from "@/components/ui";
import { api } from "@/lib/api";
import { localDate } from "@/lib/date";
import { colors } from "@/lib/theme";

const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const toTime = (min: number) => { const m = ((min % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const sleepHours = (bed: string, wake: string) => (((toMin(wake) - toMin(bed)) + 1440) % 1440) / 60;

function TimeStepper({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Row style={{ justifyContent: "space-between" }}>
      <T variant="label">{label}</T>
      <Row style={{ gap: 16 }}>
        <Pressable hitSlop={10} onPress={() => onChange(toTime(toMin(value) - 15))}><Ionicons name="remove-circle-outline" size={30} color={colors.muted} /></Pressable>
        <T variant="h2" style={{ width: 70, textAlign: "center" }}>{value}</T>
        <Pressable hitSlop={10} onPress={() => onChange(toTime(toMin(value) + 15))}><Ionicons name="add-circle-outline" size={30} color={colors.muted} /></Pressable>
      </Row>
    </Row>
  );
}

export default function CheckIn() {
  const date = localDate();
  const [bedtime, setBedtime] = useState("23:00");
  const [wakeTime, setWakeTime] = useState("07:00");
  const [r, setR] = useState<Record<string, number | null>>({ sleepQuality: null, soreness: null, energy: null, stress: null, motivation: null });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<{ log: Record<string, unknown> | null }>("GET", `/recovery?date=${date}`).then(({ log }) => {
      if (!log) return;
      if (typeof log.bedtime === "string") setBedtime(log.bedtime);
      if (typeof log.wakeTime === "string") setWakeTime(log.wakeTime);
      setR((prev) => Object.fromEntries(Object.keys(prev).map((k) => [k, typeof log[k] === "number" ? (log[k] as number) : null])));
    }).catch(() => {});
  }, [date]);

  const hours = sleepHours(bedtime, wakeTime);
  const set = (k: string) => (v: number) => setR((p) => ({ ...p, [k]: v }));

  async function save() {
    setSaving(true);
    try {
      await api("PUT", "/recovery", { date, bedtime, wakeTime, sleepHours: Math.round(hours * 100) / 100, ...r });
      router.back();
    } catch (e) {
      Alert.alert("Couldn't save", (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Card>
        <T variant="h3">{"Last night's sleep"}</T>
        <TimeStepper label="Bedtime" value={bedtime} onChange={setBedtime} />
        <TimeStepper label="Woke up" value={wakeTime} onChange={setWakeTime} />
        <T color={hours < 7 ? colors.warn : colors.primary}>{hours.toFixed(2).replace(/\.?0+$/, "")} hours</T>
        <Rating label="Sleep quality" value={r.sleepQuality} onChange={set("sleepQuality")} low="terrible" high="great" />
      </Card>
      <Card>
        <T variant="h3">How do you feel?</T>
        <Rating label="Muscle soreness" value={r.soreness} onChange={set("soreness")} low="none" high="very sore" />
        <Rating label="Energy" value={r.energy} onChange={set("energy")} low="drained" high="full of energy" />
        <Rating label="Stress" value={r.stress} onChange={set("stress")} low="calm" high="very stressed" />
        <Rating label="Motivation to train" value={r.motivation} onChange={set("motivation")} low="none" high="fired up" />
      </Card>
      <Button title="Save check-in" onPress={save} loading={saving} />
    </Screen>
  );
}
