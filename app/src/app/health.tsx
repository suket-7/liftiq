import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useState, type ComponentProps } from "react";
import { Linking, Platform, View } from "react-native";
import { Button, Card, CardHeader, Loading, Row, Screen, T } from "@/components/ui";
import { connectHealth, disconnectHealth, healthName, healthUnavailableReason, isHealthConnected, lastHealthSync, syncHealth } from "@/lib/health";
import { colors, section } from "@/lib/theme";
import { useToast } from "@/lib/toast";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** Connect Health Connect / Apple Health and sync steps, sleep and resting heart rate. */
export default function Health() {
  const toast = useToast();
  const [reason, setReason] = useState<string | null | undefined>(undefined);
  const [connected, setConnected] = useState(false);
  const [last, setLast] = useState<number | null>(null);
  const [busy, setBusy] = useState<"connect" | "sync" | null>(null);
  const [result, setResult] = useState<{ steps: number; sleep: number; restingHr: number } | null>(null);

  const refresh = useCallback(() =>
    Promise.all([healthUnavailableReason().catch((e: Error) => e.message), isHealthConnected(), lastHealthSync()])
      .then(([why, on, at]) => { setReason(why); setConnected(on); setLast(at); }), []);
  useEffect(() => {
    Promise.all([healthUnavailableReason().catch((e: Error) => e.message), isHealthConnected(), lastHealthSync()])
      .then(([why, on, at]) => { setReason(why); setConnected(on); setLast(at); });
  }, []);
  if (reason === undefined) return <Loading />;

  async function sync() {
    setBusy("sync");
    try {
      const r = await syncHealth(14);
      setResult(r);
      toast(r ? "Synced the last 14 days" : "Nothing to sync yet");
      await refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  async function connect() {
    setBusy("connect");
    try {
      const ok = await connectHealth();
      if (!ok) { toast(`No access given. You can allow it in ${healthName} settings.`, "error"); return; }
      toast(`Connected to ${healthName}`);
      await refresh();
      setBusy(null);
      await sync();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  const rows: { icon: IconName; title: string; text: string }[] = [
    { icon: "footsteps", title: "Steps", text: "Daily total, counted once even if several apps record them" },
    { icon: "moon", title: "Sleep", text: "Fills in nights you didn't log yourself; your own check-ins always win" },
    { icon: "heart", title: "Resting heart rate", text: "A resting pulse well above your usual lowers today's readiness" },
  ];

  return (
    <Screen>
      <Card tint={connected ? section.recovery : undefined}>
        <CardHeader icon={Platform.OS === "ios" ? "logo-apple" : "fitness"} color={section.recovery} title={healthName}
          subtitle={reason ?? (connected ? `Connected${last ? ` · last synced ${new Date(last).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : ""}` : "Not connected")} />
        {reason ? <T variant="small" color={colors.warn}>{reason}</T> : connected ? (
          <>
            <Button title="Sync now" icon="sync" onPress={sync} loading={busy === "sync"} />
            {result ? <T variant="small">Updated {result.steps} days of steps, {result.sleep} nights of sleep and {result.restingHr} days of resting heart rate.</T> : null}
            <Row>
              <View style={{ flex: 1 }}><Button title={`Open ${healthName}`} variant="ghost" onPress={() => void Linking.openSettings()} /></View>
              <View style={{ flex: 1 }}><Button title="Disconnect" variant="ghost" onPress={async () => { await disconnectHealth(); await refresh(); toast(`Stopped syncing. To remove access fully, turn it off in ${healthName}.`, "info"); }} /></View>
            </Row>
          </>
        ) : <Button title={`Connect ${healthName}`} icon="link" onPress={connect} loading={busy === "connect"} />}
      </Card>

      <Card>
        <CardHeader icon="eye" color={colors.accent} title="What LiftIQ reads" subtitle="Read-only: LiftIQ never writes to it" />
        {rows.map((r) => (
          <Row key={r.title} style={{ alignItems: "flex-start", gap: 12, paddingVertical: 4 }}>
            <Ionicons name={r.icon} size={18} color={section.recovery} style={{ marginTop: 2 }} />
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: "600" }}>{r.title}</T>
              <T variant="small">{r.text}</T>
            </View>
          </Row>
        ))}
        <T variant="small" color={colors.faint}>Data from watches and other apps (Fitbit, Garmin, Samsung, Mi Band…) reaches LiftIQ through {healthName} when those apps share with it.</T>
      </Card>
    </Screen>
  );
}
