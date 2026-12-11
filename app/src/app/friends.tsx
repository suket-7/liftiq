import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Share, View } from "react-native";
import { Button, Card, CardHeader, IconButton, Input, ListRow, Loading, Row, Screen, T } from "@/components/ui";
import { api } from "@/lib/api";
import { localDate } from "@/lib/date";
import { haptic } from "@/lib/haptics";
import { colors, section } from "@/lib/theme";
import { useApi } from "@/lib/useApi";

export interface SocialOverview {
  code: string;
  isTrainer: boolean;
  clientCount: number;
  leaderboard: { id: string; name: string; me: boolean; workouts: number; sets: number; streak: number }[];
  trainer: { id: string; name: string } | null;
  notes: { id: string; text: string; at: string; read: boolean }[];
}

const MEDAL = ["#FBBF24", "#CBD5E1", "#D97706"];

export default function Friends() {
  const { data, error, reload } = useApi<SocialOverview>(`/social?date=${localDate()}`);
  const [friendCode, setFriendCode] = useState("");
  const [trainerCode, setTrainerCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  if (!data) return <Loading error={error} onRetry={reload} />;

  async function run(key: string, fn: () => Promise<unknown>, done?: string) {
    setBusy(key);
    try {
      await fn();
      haptic.success();
      if (done) Alert.alert(done);
      await reload();
    } catch (e) {
      haptic.error();
      Alert.alert("Couldn't do that", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const shareCode = () => void Share.share({ message: `Train with me on LiftIQ! Add me as a friend with my code: ${data.code}` });
  const friends = data.leaderboard.filter((p) => !p.me);

  function removeFriend(id: string, name: string) {
    Alert.alert(`Remove ${name}?`, "You'll stop seeing each other's weekly totals.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => void run(`rm-${id}`, () => api("DELETE", `/social/friends/${id}`)) },
    ]);
  }

  function joinTrainer() {
    Alert.alert(
      "Share your logs with this trainer?",
      "Your trainer will see your goal, targets, food totals, workouts, weight trend, sleep, steps and readiness, and can send you notes. You can leave any time.",
      [{ text: "Cancel", style: "cancel" }, {
        text: "Share and join",
        onPress: () => void run("trainer", () => api("POST", "/social/trainer", { code: trainerCode, agree: true }).then(() => setTrainerCode("")), "You're connected to your trainer"),
      }],
    );
  }

  function leaveTrainer() {
    Alert.alert(`Leave ${data!.trainer?.name}?`, "They'll stop seeing your logs straight away.", [
      { text: "Cancel", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: () => void run("leave", () => api("DELETE", "/social/trainer")) },
    ]);
  }

  return (
    <Screen>
      <Card tint={section.progress}>
        <CardHeader icon="qr-code" color={section.progress} title="Your invite code" subtitle="Friends and clients enter it to connect with you" />
        <Row style={{ justifyContent: "space-between" }}>
          <T selectable style={{ fontSize: 30, fontWeight: "900", letterSpacing: 4 }}>{data.code}</T>
          <Button title="Share" icon="share-social" variant="secondary" onPress={shareCode} />
        </Row>
      </Card>

      <Card>
        <CardHeader icon="podium" color={colors.warn} title="This week's leaderboard" subtitle="Workouts, then hard sets, then logging streak" />
        {data.leaderboard.map((p, i) => (
          <Row key={p.id} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, gap: 12 }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: (MEDAL[i] ?? colors.faint) + "26", borderWidth: 1, borderColor: (MEDAL[i] ?? colors.faint) + "55" }}>
              <T variant="small" color={MEDAL[i] ?? colors.muted} style={{ fontWeight: "800" }}>{i + 1}</T>
            </View>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: p.me ? "800" : "600" }} color={p.me ? colors.primary : colors.text}>{p.name}</T>
              <T variant="small">{`${p.workouts} workout${p.workouts === 1 ? "" : "s"} · ${p.sets} sets · ${p.streak}-day streak`}</T>
            </View>
            {!p.me ? <IconButton icon="person-remove-outline" label={`Remove ${p.name}`} color={colors.faint} size={18} onPress={() => removeFriend(p.id, p.name)} /> : null}
          </Row>
        ))}
        {!friends.length ? <T variant="small">Add friends to see how your week compares. Training together is the easiest way to stay consistent.</T> : null}
        <Row style={{ alignItems: "flex-end" }}>
          <Input label="Add a friend" placeholder="Their 8-letter code" value={friendCode} onChangeText={(t) => setFriendCode(t.toUpperCase())} autoCapitalize="characters" maxLength={8} style={{ flex: 1 }} />
          <Button title="Add" icon="person-add" onPress={() => void run("friend", () => api("POST", "/social/friends", { code: friendCode }).then(() => setFriendCode("")))} loading={busy === "friend"} disabled={friendCode.length !== 8} />
        </Row>
        <T variant="small" color={colors.faint}>Friends see only your first name and these weekly totals.</T>
      </Card>

      <Card>
        <CardHeader icon="ribbon" color={section.train} title="Your trainer" subtitle={data.trainer ? data.trainer.name : "Train with a personal trainer on LiftIQ"} />
        {data.trainer ? (
          <>
            {data.notes.length ? (
              <View style={{ gap: 6 }}>
                {data.notes.slice(0, 3).map((n) => (
                  <Row key={n.id} style={{ alignItems: "flex-start", gap: 8 }}>
                    <Ionicons name="chatbox-ellipses-outline" size={15} color={section.train} style={{ marginTop: 2 }} />
                    <T variant="small" color={colors.text} style={{ flex: 1 }}>{n.text}</T>
                  </Row>
                ))}
              </View>
            ) : <T variant="small">Notes from your trainer will appear here and on your Today screen.</T>}
            <ListRow first icon="exit-outline" label={`Leave ${data.trainer.name}`} detail="They stop seeing your logs straight away" onPress={leaveTrainer} danger />
          </>
        ) : (
          <Row style={{ alignItems: "flex-end" }}>
            <Input label="Trainer's code" placeholder="8-letter code" value={trainerCode} onChangeText={(t) => setTrainerCode(t.toUpperCase())} autoCapitalize="characters" maxLength={8} style={{ flex: 1 }} />
            <Button title="Join" onPress={joinTrainer} loading={busy === "trainer"} disabled={trainerCode.length !== 8} />
          </Row>
        )}
      </Card>

      <Card onPress={() => router.push("/trainer")} accessibilityLabel="Trainer mode: coach your clients in LiftIQ">
        <CardHeader icon="people" color={section.coach} title="Are you a personal trainer?"
          subtitle={data.isTrainer ? `Trainer mode is on · ${data.clientCount} client${data.clientCount === 1 ? "" : "s"}` : "See your clients' food, training and recovery in one place"}
          right={<Ionicons name="chevron-forward" size={18} color={colors.faint} />} />
      </Card>
    </Screen>
  );
}
