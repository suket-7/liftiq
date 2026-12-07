import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { ExerciseFigure } from "@/components/ExerciseFigure";
import { BarChart, Button, Card, CardHeader, EmptyState, Input, LineChart, Loading, Row, Screen, SectionHeader, T } from "@/components/ui";
import { api, type Exercise } from "@/lib/api";
import { prettyDate, shortDay } from "@/lib/date";
import { targetsText } from "@/lib/exercises";
import { colors, section } from "@/lib/theme";
import { useToast } from "@/lib/toast";
import { useApi } from "@/lib/useApi";

interface Rec { weight: number; reps: number; date: string }
interface Session { workoutId: string; date: string; e1rm: number; sets: { weight: number; reps: number; rir: number | null }[]; volume: number; avgRir: number | null }
interface History {
  exercise: Exercise;
  sessions: Session[];
  records: { e1rm: { value: number; date: string } | null; rm1: Rec | null; rm5: Rec | null; rm10: Rec | null; bestSet: Rec | null };
}

/** Everything about one exercise: how to do it, your records, charts and every session. */
export default function ExerciseHistory() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const { data, error, loading, reload } = useApi<History>(`/stats/exercise/${id}`);
  const [note, setNote] = useState("");
  const [savedNote, setSavedNote] = useState("");
  useEffect(() => {
    api<{ notes: Record<string, string> }>("GET", "/exercise-notes").then((r) => { setNote(r.notes[id] ?? ""); setSavedNote(r.notes[id] ?? ""); }).catch(() => {});
  }, [id]);

  if (!data) return <Loading error={error} onRetry={reload} />;
  const ex = data.exercise;
  const chronological = data.sessions.slice().reverse();
  const chartW = width - 66;

  async function saveNote() {
    try {
      await api("PUT", `/exercise-notes/${id}`, { text: note });
      setSavedNote(note.trim());
      toast(note.trim() ? "Note saved" : "Note removed");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  const rec = data.records;
  const tiles: { label: string; value: string; sub?: string }[] = [
    { label: "Best est. 1RM", value: rec.e1rm ? `${rec.e1rm.value} kg` : "–", sub: rec.e1rm ? prettyDate(rec.e1rm.date) : undefined },
    { label: "Heaviest weight", value: rec.rm1 ? `${rec.rm1.weight} kg` : "–", sub: rec.rm1 ? `× ${rec.rm1.reps} · ${prettyDate(rec.rm1.date)}` : undefined },
    { label: "Best for 5 reps", value: rec.rm5 ? `${rec.rm5.weight} kg` : "–", sub: rec.rm5 ? `× ${rec.rm5.reps} · ${prettyDate(rec.rm5.date)}` : undefined },
    { label: "Best for 10 reps", value: rec.rm10 ? `${rec.rm10.weight} kg` : "–", sub: rec.rm10 ? `× ${rec.rm10.reps} · ${prettyDate(rec.rm10.date)}` : undefined },
  ];

  return (
    <>
      <Stack.Screen options={{ title: ex.name }} />
      <Screen refreshing={loading} onRefresh={reload}>
        <Card>
          <Row style={{ gap: 14 }}>
            <ExerciseFigure exercise={ex} size={96} />
            <View style={{ flex: 1, gap: 4 }}>
              <T variant="h3">{ex.name}</T>
              <T variant="small" color={colors.primary}>{targetsText(ex)}</T>
              <T variant="small">{data.sessions.length} session{data.sessions.length === 1 ? "" : "s"} logged</T>
            </View>
          </Row>
        </Card>

        <Card>
          <CardHeader icon="pin" color={colors.warn} title="Your note" subtitle="Shown on this exercise in every workout" />
          <Input value={note} onChangeText={setNote} placeholder="e.g. Seat height 4, grip just outside shoulders" multiline maxLength={500}
            style={{ height: 80, paddingTop: 12, textAlignVertical: "top" }} />
          {note.trim() !== savedNote ? <Button title="Save note" icon="checkmark" variant="secondary" onPress={saveNote} /> : null}
        </Card>

        {data.sessions.length === 0 ? (
          <Card><EmptyState icon="stats-chart-outline" title="No sessions yet" text="Do this exercise in a workout and your records and charts will appear here." /></Card>
        ) : (
          <>
            <SectionHeader title="Records" icon="trophy" color={colors.warn} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              {tiles.map((t) => (
                <Card key={t.label} style={{ width: (width - 32 - 12) / 2, gap: 2, padding: 14 }}>
                  <T variant="small">{t.label}</T>
                  <T variant="h2">{t.value}</T>
                  {t.sub ? <T variant="small" color={colors.faint}>{t.sub}</T> : null}
                </Card>
              ))}
            </View>
            {rec.bestSet ? <T variant="small">Best single set by volume: {rec.bestSet.weight} kg × {rec.bestSet.reps} ({prettyDate(rec.bestSet.date)})</T> : null}

            {chronological.length > 1 ? (
              <Card>
                <CardHeader icon="trending-up" color={section.progress} title="Strength" subtitle="Estimated 1-rep max per session (kg)" />
                <LineChart width={chartW} series={[{ values: chronological.map((p) => p.e1rm), color: section.progress, dots: true, strokeWidth: 3 }]} labels={chronological.map((p) => shortDay(p.date))} />
              </Card>
            ) : null}

            {chronological.filter((p) => p.avgRir != null).length > 1 ? (
              <Card>
                <CardHeader icon="speedometer" color={colors.accent} title="Effort" subtitle="Average reps in reserve per session (lower = harder)" />
                <BarChart width={chartW} values={chronological.map((p) => p.avgRir ?? 0)} labels={chronological.map((p, i) => (i % 2 === 0 ? shortDay(p.date) : ""))} color={colors.accent} />
                <View style={{ padding: 10, borderRadius: 12, backgroundColor: colors.cardAlt, gap: 4 }}>
                  <T variant="label">RIR and RPE</T>
                  <T variant="small">RIR 0 = RPE 10 (nothing left) · RIR 1 = RPE 9 · RIR 2 = RPE 8 · RIR 3 = RPE 7. Most working sets belong at RIR 1–3.</T>
                </View>
              </Card>
            ) : null}

            <SectionHeader title="Sessions" icon="time" />
            <Card>
              {data.sessions.map((p, i) => (
                <View key={p.workoutId + i} style={{ paddingVertical: 10, gap: 4, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <T style={{ fontWeight: "700" }} onPress={() => router.push(`/workout/${p.workoutId}`)}>{prettyDate(p.date)}</T>
                    <T variant="small">e1RM {p.e1rm} kg · {p.volume.toLocaleString()} kg</T>
                  </Row>
                  <T variant="small" color={colors.text}>{p.sets.map((s) => `${s.weight}×${s.reps}${s.rir != null ? ` @${s.rir}` : ""}`).join("   ")}</T>
                </View>
              ))}
              <T variant="small" color={colors.faint}>{"\"@2\" means 2 reps in reserve."}</T>
            </Card>
          </>
        )}
      </Screen>
    </>
  );
}
