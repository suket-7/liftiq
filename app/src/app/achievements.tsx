import { Card, CardHeader, Loading, Row, Screen, SectionHeader, T } from "@/components/ui";
import { BadgeProgress, plural, StreakTile, type Summary } from "@/components/WeekSummary";
import { localDate } from "@/lib/date";
import { colors } from "@/lib/theme";
import { useApi } from "@/lib/useApi";

/** All streaks and badges, earned ones first. */
export default function Achievements() {
  const { data, error, loading, reload } = useApi<Summary>(`/progress/summary?date=${localDate()}`);
  if (!data) return <Loading error={error} onRetry={reload} />;
  const earned = data.badges.filter((b) => b.earned);
  const todo = data.badges.filter((b) => !b.earned).sort((a, b) => b.value / b.target - a.value / a.target);
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Card>
        <CardHeader icon="flame" color={colors.warn} title="Streaks" subtitle={`Longest food-logging streak: ${data.streaks.longestLogging} ${plural(data.streaks.longestLogging, "day", "days")}`} />
        <Row style={{ gap: 12 }}>
          <StreakTile value={data.streaks.logging} label={plural(data.streaks.logging, "day", "days") + " logging food"} />
          <StreakTile value={data.streaks.checkin} label={plural(data.streaks.checkin, "day", "days") + " of check-ins"} />
          <StreakTile value={data.streaks.workoutWeeks} label={plural(data.streaks.workoutWeeks, "week", "weeks") + " training 2×+"} />
        </Row>
        <T variant="small" color={colors.faint}>A day counts once you log something. Today still counts until midnight.</T>
      </Card>

      <SectionHeader title={`Earned · ${earned.length}`} icon="trophy" color={colors.warn} />
      {earned.length ? <Card>{earned.map((b) => <BadgeProgress key={b.id} b={b} />)}</Card>
        : <T variant="small">Your first badge is close. Finish a workout or log food for a week.</T>}

      <SectionHeader title={`Up next · ${todo.length}`} icon="ribbon" />
      <Card>{todo.map((b) => <BadgeProgress key={b.id} b={b} />)}</Card>
    </Screen>
  );
}
