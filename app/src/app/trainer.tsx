import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { Button, Card, CardHeader, EmptyState, Loading, Row, Screen, T, Tap } from "@/components/ui";
import { api } from "@/lib/api";
import { localDate } from "@/lib/date";
import { bandColor, colors, section } from "@/lib/theme";
import { useApi } from "@/lib/useApi";
import type { SocialOverview } from "./friends";

interface ClientRow {
  id: string; name: string; goal: string | null; readiness: number; band: "high" | "normal" | "low";
  workoutsLast14: number; protein7: number | null; proteinTarget: number; loggedDays7: number; weeklyRate: number | null;
}

/** Trainer mode: turn it on, share your code with clients, and see who needs attention first. */
export default function Trainer() {
  const overview = useApi<SocialOverview>(`/social?date=${localDate()}`);
  const on = overview.data?.isTrainer ?? false;
  const clients = useApi<{ clients: ClientRow[] }>(on ? `/trainer/clients?date=${localDate()}` : null);
  const [saving, setSaving] = useState(false);

  async function setMode(next: boolean) {
    setSaving(true);
    try {
      await api("PUT", "/me/trainer", { on: next });
      await overview.reload();
    } catch (e) {
      Alert.alert("Couldn't save", (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!overview.data) return <Loading error={overview.error} onRetry={overview.reload} />;

  if (!on) {
    return (
      <Screen>
        <Card tint={section.coach}>
          <CardHeader icon="people" color={section.coach} title="Trainer mode" subtitle="Coach your clients from one app, for free" />
          {[
            "Clients join with your invite code and agree to share their logs with you.",
            "See each client's readiness, workouts, protein and weight trend, with whoever needs attention first.",
            "Send notes that appear on their Today screen.",
            "Clients can leave any time, which ends your access straight away.",
          ].map((t) => (
            <Row key={t} style={{ alignItems: "flex-start", gap: 8 }}>
              <Ionicons name="checkmark-circle" size={16} color={colors.primary} style={{ marginTop: 2 }} />
              <T variant="small" color={colors.text} style={{ flex: 1 }}>{t}</T>
            </Row>
          ))}
          <Button title="Turn on trainer mode" icon="ribbon" onPress={() => void setMode(true)} loading={saving} />
        </Card>
      </Screen>
    );
  }

  const list = clients.data?.clients ?? [];
  return (
    <Screen refreshing={clients.loading} onRefresh={clients.reload}>
      <Card tint={section.coach}>
        <CardHeader icon="qr-code" color={section.coach} title={`Your code: ${overview.data.code}`} subtitle="Clients enter it in Progress → Friends & trainer" />
      </Card>
      {clients.data ? (
        list.length ? list.map((c) => (
          <Card key={c.id} onPress={() => router.push(`/trainer/${c.id}`)} accessibilityLabel={`${c.name}, readiness ${c.readiness}`}>
            <Row style={{ gap: 12 }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: bandColor(c.band) }}>
                <T style={{ fontWeight: "800" }} color={bandColor(c.band)}>{c.readiness}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T variant="h3">{c.name}</T>
                <T variant="small">{`${c.workoutsLast14} workouts in 2 weeks · protein ${c.protein7 != null ? `${Math.round(c.protein7)}/${c.proteinTarget} g` : "not logged"} · food logged ${c.loggedDays7}/7 days`}</T>
                {c.weeklyRate != null ? <T variant="small">{`Weight ${c.weeklyRate > 0 ? "+" : ""}${c.weeklyRate} kg/week${c.goal ? ` · goal: ${c.goal}` : ""}`}</T> : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.faint} />
            </Row>
          </Card>
        )) : <Card><EmptyState icon="people-outline" title="No clients yet" text={`Share your code ${overview.data.code} with your clients. Once they join, they'll show up here.`} /></Card>
      ) : <Loading error={clients.error} onRetry={clients.reload} />}
      <Tap onPress={() => Alert.alert("Turn off trainer mode?", "All your clients will be disconnected.", [
        { text: "Cancel", style: "cancel" }, { text: "Turn off", style: "destructive", onPress: () => void setMode(false) },
      ])} accessibilityRole="button" style={{ alignSelf: "center", padding: 8 }}>
        <T variant="small" color={colors.danger}>Turn off trainer mode</T>
      </Tap>
    </Screen>
  );
}
