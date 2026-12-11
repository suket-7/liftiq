import Ionicons from "@expo/vector-icons/Ionicons";
import * as Sharing from "expo-sharing";
import { useLocalSearchParams } from "expo-router";
import { useRef, useState, type ComponentProps, type ComponentRef } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { captureRef } from "react-native-view-shot";
import { Button, Glow, Gradient, Loading, Screen, T } from "@/components/ui";
import { localDate, prettyDate } from "@/lib/date";
import { haptic } from "@/lib/haptics";
import { colors, section } from "@/lib/theme";
import { useApi } from "@/lib/useApi";
import type { WeeklyReview } from "./review";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** On-screen size of the card. It's saved at 1080 × 1920, the size Instagram and WhatsApp stories use. */
const W = 300;
const H = (W * 16) / 9;

interface CardContent { kicker: string; big: string; unit?: string; title: string; lines: string[]; color: string; icon: IconName }

/** A story-sized picture of a win: a record, a week, or a streak. */
function StoryCard({ c }: { c: CardContent }) {
  return (
    <Gradient from="#0B1220" to="#05070B" angle="vertical" style={{ width: W, height: H, borderRadius: 24, padding: 24, justifyContent: "space-between" }}>
      <Glow color={c.color} size={420} opacity={0.35} style={{ top: -180, right: -160 }} />
      <Glow color="#A78BFA" size={380} opacity={0.18} style={{ bottom: -170, left: -170 }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="barbell" size={16} color={colors.onPrimary} />
        </View>
        <T style={{ fontWeight: "800", letterSpacing: 0.5 }}>LiftIQ</T>
      </View>
      <View style={{ gap: 10 }}>
        <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: c.color + "26", borderWidth: 1, borderColor: c.color + "55" }}>
          <Ionicons name={c.icon} size={13} color={c.color} />
          <T variant="label" color={c.color}>{c.kicker}</T>
        </View>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6 }}>
          <T style={{ fontSize: 72, lineHeight: 76, fontWeight: "900", letterSpacing: -2 }}>{c.big}</T>
          {c.unit ? <T variant="h2" color={colors.muted} style={{ marginBottom: 12 }}>{c.unit}</T> : null}
        </View>
        <T variant="h2">{c.title}</T>
        <View style={{ gap: 6, marginTop: 6 }}>
          {c.lines.map((l) => (
            <View key={l} style={{ flexDirection: "row", gap: 8, alignItems: "center", backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", paddingHorizontal: 12, paddingVertical: 9 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.color }} />
              <T variant="small" color={colors.text} style={{ flex: 1 }}>{l}</T>
            </View>
          ))}
        </View>
      </View>
      <T variant="small" color={colors.faint}>Tracked with LiftIQ · science-based lifting</T>
    </Gradient>
  );
}

function weekContent(r: WeeklyReview): CardContent {
  const s = r.stats;
  const lines = [
    `${s.sets} hard sets`,
    s.avgProtein != null ? `${s.avgProtein} g protein a day` : null,
    s.avgSleep != null ? `${s.avgSleep.toFixed(1)} h sleep a night` : null,
    s.records.length ? `${s.records.length} new record${s.records.length > 1 ? "s" : ""}: ${s.records[0].name}` : null,
  ].filter((l): l is string => Boolean(l));
  return { kicker: "MY WEEK", big: String(s.workouts), unit: s.workouts === 1 ? "workout" : "workouts", title: `${prettyDate(s.weekStart)} – ${prettyDate(s.weekEnd)}`, lines, color: section.coach, icon: "calendar" };
}

export default function Share() {
  const p = useLocalSearchParams<{ kind?: "week" | "pr" | "streak"; name?: string; e1rm?: string; previous?: string; days?: string; weeks?: string }>();
  const kind = p.kind ?? "week";
  const week = useApi<{ review: WeeklyReview }>(kind === "week" ? `/review/weekly?date=${localDate()}` : null);
  const card = useRef<ComponentRef<typeof View>>(null);
  const [sharing, setSharing] = useState(false);

  let content: CardContent | null = null;
  if (kind === "pr" && p.name && p.e1rm) {
    const gain = p.previous ? Math.round((Number(p.e1rm) - Number(p.previous)) * 10) / 10 : null;
    content = {
      kicker: "NEW PERSONAL RECORD", big: p.e1rm, unit: "kg", title: p.name, color: colors.warn, icon: "trophy",
      lines: [gain && gain > 0 ? `+${gain} kg on my estimated 1-rep max` : "Best estimated 1-rep max yet", "Progressive overload, tracked set by set"],
    };
  } else if (kind === "streak" && p.days) {
    content = {
      kicker: "STREAK", big: p.days, unit: "days", title: "Logging every single day", color: colors.warn, icon: "flame",
      lines: [p.weeks && Number(p.weeks) > 0 ? `${p.weeks} weeks in a row with a workout` : "Food, training and sleep, every day", "Consistency beats intensity"],
    };
  } else if (kind === "week" && week.data) {
    content = weekContent(week.data.review);
  }

  async function share() {
    setSharing(true);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert("Sharing isn't available", "This phone doesn't support sharing from apps.");
        return;
      }
      const uri = await captureRef(card, { format: "png", quality: 1, result: "tmpfile", width: 1080, height: 1920 });
      haptic.success();
      await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: "Share to your story" });
    } catch (e) {
      Alert.alert("Couldn't share", (e as Error).message);
    } finally {
      setSharing(false);
    }
  }

  if (!content) return kind === "week" ? <Loading error={week.error} onRetry={week.reload} /> : <Screen><T>Nothing to share yet.</T></Screen>;
  return (
    <Screen animate={false}>
      <View style={{ alignItems: "center" }}>
        {/* collapsable={false} keeps this view real on Android, so it can be captured. */}
        <View ref={card} collapsable={false} style={styles.shadow}>
          <StoryCard c={content} />
        </View>
      </View>
      <Button title="Share to Instagram, WhatsApp…" icon="share-social" onPress={share} loading={sharing} />
      <T variant="small" style={{ textAlign: "center" }}>Saved as a story-sized picture (1080 × 1920). Pick Instagram, WhatsApp or any app.</T>
    </Screen>
  );
}

const styles = StyleSheet.create({
  shadow: { borderRadius: 24, shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } },
});
