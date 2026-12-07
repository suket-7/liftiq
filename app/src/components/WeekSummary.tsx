import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import type { ComponentProps } from "react";
import { View } from "react-native";
import { Card, CardHeader, Row, T } from "@/components/ui";
import { colors, section } from "@/lib/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

export interface Week {
  start: string; end: string; workouts: number; sets: number; foodDays: number; avgKcal: number | null; avgProtein: number | null;
  proteinDays: number; avgSteps: number | null; avgSleep: number | null; waterDays: number;
}
export interface Badge { id: string; icon: string; title: string; description: string; value: number; target: number; earned: boolean }
export interface Summary {
  streaks: { logging: number; checkin: number; workoutWeeks: number; longestLogging: number };
  thisWeek: Week; lastWeek: Week; targets: { protein: number; kcal: number; water: number }; badges: Badge[];
}

/** "↑ 2 vs last week" style comparison. */
function delta(now: number | null, before: number | null, unit = "") {
  if (now == null || before == null) return null;
  const d = Math.round((now - before) * 10) / 10;
  if (d === 0) return { text: "same as last week", color: colors.faint };
  return { text: `${d > 0 ? "↑" : "↓"} ${Math.abs(d).toLocaleString()}${unit} vs last week`, color: colors.muted };
}

function Stat({ icon, color, label, value, compare }: { icon: IconName; color: string; label: string; value: string; compare: ReturnType<typeof delta> }) {
  return (
    <View style={{ width: "50%", paddingVertical: 8, paddingRight: 8, gap: 2 }}>
      <Row style={{ gap: 6 }}>
        <Ionicons name={icon} size={14} color={color} />
        <T variant="small">{label}</T>
      </Row>
      <T variant="h3">{value}</T>
      {compare ? <T variant="small" color={compare.color}>{compare.text}</T> : null}
    </View>
  );
}

/** This week at a glance, compared with last week. */
export function WeekCard({ s }: { s: Summary }) {
  const w = s.thisWeek, l = s.lastWeek;
  return (
    <Card>
      <CardHeader icon="calendar" color={colors.accent} title="This week" subtitle="Monday to today, compared with last week" />
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        <Stat icon="barbell" color={section.train} label="Workouts" value={`${w.workouts} · ${w.sets} sets`} compare={delta(w.workouts, l.workouts)} />
        <Stat icon="restaurant" color={section.food} label="Avg calories" value={w.avgKcal != null ? `${w.avgKcal.toLocaleString()} kcal` : "–"} compare={delta(w.avgKcal, l.avgKcal)} />
        <Stat icon="nutrition" color={colors.protein} label="Protein target hit" value={`${w.proteinDays} of ${w.foodDays || 0} days`} compare={delta(w.proteinDays, l.proteinDays)} />
        <Stat icon="moon" color={section.recovery} label="Avg sleep" value={w.avgSleep != null ? `${w.avgSleep} h` : "–"} compare={delta(w.avgSleep, l.avgSleep, " h")} />
        <Stat icon="footsteps" color={section.today} label="Avg steps" value={w.avgSteps != null ? w.avgSteps.toLocaleString() : "–"} compare={delta(w.avgSteps, l.avgSteps)} />
        <Stat icon="water" color="#38BDF8" label="Water goal reached" value={`${w.waterDays} day${w.waterDays === 1 ? "" : "s"}`} compare={delta(w.waterDays, l.waterDays)} />
      </View>
    </Card>
  );
}

/** Streak numbers and the next badges, linking to the full list. */
export function StreaksCard({ s }: { s: Summary }) {
  const earned = s.badges.filter((b) => b.earned).length;
  const next = s.badges.filter((b) => !b.earned).sort((a, b) => b.value / b.target - a.value / a.target).slice(0, 2);
  return (
    <Card onPress={() => router.push("/achievements")} accessibilityLabel={`Streaks and badges. ${earned} of ${s.badges.length} badges earned.`}>
      <CardHeader icon="flame" color={colors.warn} title="Streaks & badges" subtitle={`${earned} of ${s.badges.length} badges earned`}
        right={<Ionicons name="chevron-forward" size={18} color={colors.faint} />} />
      <Row style={{ gap: 12 }}>
        <StreakTile value={s.streaks.logging} label={plural(s.streaks.logging, "day", "days") + " logging food"} />
        <StreakTile value={s.streaks.checkin} label={plural(s.streaks.checkin, "day", "days") + " of check-ins"} />
        <StreakTile value={s.streaks.workoutWeeks} label={plural(s.streaks.workoutWeeks, "week", "weeks") + " training 2×+"} />
      </Row>
      {next.map((b) => <BadgeProgress key={b.id} b={b} />)}
    </Card>
  );
}

/** "1 day" / "3 days" */
export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function StreakTile({ value, label }: { value: number; label: string }) {
  return (
    <View style={{ flex: 1, padding: 10, borderRadius: 14, backgroundColor: colors.cardAlt, gap: 2 }}>
      <Row style={{ gap: 4 }}>
        <Ionicons name="flame" size={16} color={value > 0 ? colors.warn : colors.faint} />
        <T variant="h2">{value}</T>
      </Row>
      <T variant="small" numberOfLines={2}>{label}</T>
    </View>
  );
}

export function BadgeProgress({ b }: { b: Badge }) {
  const pct = b.target ? b.value / b.target : 0;
  return (
    <Row style={{ gap: 12, marginTop: 4 }}>
      <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: b.earned ? colors.warn + "26" : colors.cardAlt, borderWidth: 1, borderColor: b.earned ? colors.warn : colors.border }}>
        <Ionicons name={b.icon as IconName} size={18} color={b.earned ? colors.warn : colors.faint} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <T style={{ fontWeight: "700" }}>{b.title}</T>
          <T variant="small">{b.earned ? "Earned" : `${b.value} / ${b.target}`}</T>
        </Row>
        <T variant="small">{b.description}</T>
        {!b.earned ? (
          <View style={{ height: 5, borderRadius: 3, backgroundColor: colors.border, overflow: "hidden" }}>
            <View style={{ width: `${Math.round(pct * 100)}%`, height: "100%", backgroundColor: colors.warn }} />
          </View>
        ) : null}
      </View>
    </Row>
  );
}
