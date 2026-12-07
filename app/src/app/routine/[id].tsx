import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { ExerciseFigure } from "@/components/ExerciseFigure";
import { ExercisePicker, ExerciseSheet } from "@/components/ExercisePicker";
import { Button, Card, EmptyState, IconButton, Input, Loading, Row, Screen, T } from "@/components/ui";
import { api, type Exercise, type Routine, type RoutineExercise } from "@/lib/api";
import { targetsText, useExercises } from "@/lib/exercises";
import { colors } from "@/lib/theme";
import { useToast } from "@/lib/toast";

/** Starting sets and reps for a newly added exercise, by type. */
function defaultsFor(e: Exercise): RoutineExercise {
  if (e.id === "plank" || e.id === "mountain_climber") return { exerciseId: e.id, sets: 3, repMin: 30, repMax: 60 };
  return e.compound ? { exerciseId: e.id, sets: 3, repMin: 6, repMax: 10 } : { exerciseId: e.id, sets: 3, repMin: 10, repMax: 15 };
}

/** Create (id = "new") or edit one of "My workouts". */
export default function RoutineEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === "new";
  const toast = useToast();
  const { byId } = useExercises();
  const [loaded, setLoaded] = useState(isNew);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [items, setItems] = useState<RoutineExercise[]>([]);
  const [picker, setPicker] = useState(false);
  const [details, setDetails] = useState<Exercise | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isNew) return;
    api<{ routines: Routine[] }>("GET", "/routines")
      .then(({ routines }) => {
        const r = routines.find((x) => x._id === id);
        if (!r) throw new Error("This workout was deleted.");
        setName(r.name);
        setItems(r.exercises);
        setLoaded(true);
      })
      .catch((e: Error) => setLoadError(e.message));
  }, [id, isNew]);

  if (!loaded) return <Loading error={loadError} onRetry={() => router.back()} />;

  const patch = (i: number, p: Partial<RoutineExercise>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, dir: -1 | 1) => setItems((xs) => {
    const j = i + dir;
    if (j < 0 || j >= xs.length) return xs;
    const next = [...xs];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  function add(e: Exercise) {
    setItems((xs) => [...xs, defaultsFor(e)]);
    setPicker(false);
    toast(`Added ${e.name}`, "info");
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const body = { name: name.trim(), exercises: items };
      if (isNew) await api("POST", "/routines", body);
      else await api("PUT", `/routines/${id}`, body);
      toast(isNew ? "Workout created" : "Workout saved");
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function remove() {
    Alert.alert("Delete this workout?", "Your past sessions stay in your history.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive", onPress: async () => {
          try {
            await api("DELETE", `/routines/${id}`);
            toast("Workout deleted");
            router.back();
          } catch (e) {
            toast((e as Error).message, "error");
          }
        },
      },
    ]);
  }

  return (
    <>
      <Stack.Screen options={{ title: isNew ? "New workout" : "Edit workout" }} />
      <Screen>
        <Input label="Name" value={name} onChangeText={setName} placeholder="e.g. Push day, Home legs, Arms" maxLength={60} />

        {items.length === 0 ? (
          <Card>
            <EmptyState icon="barbell-outline" title="Add your exercises" text="Pick from 95 exercises. Star your favourites and they'll show first." action={{ title: "Add exercise", icon: "add", onPress: () => setPicker(true) }} />
          </Card>
        ) : null}

        {items.map((it, i) => {
          const ex = byId(it.exerciseId);
          const seconds = it.exerciseId === "plank" || it.exerciseId === "mountain_climber";
          return (
            <Card key={`${it.exerciseId}-${i}`}>
              <Row>
                {ex ? <ExerciseFigure exercise={ex} size={48} animate={false} /> : null}
                <View style={{ flex: 1 }}>
                  <T variant="h3" onPress={() => ex && setDetails(ex)}>{ex?.name ?? it.exerciseId}</T>
                  {ex ? <T variant="small" color={colors.primary} numberOfLines={1}>{targetsText(ex)}</T> : null}
                </View>
                <Row style={{ gap: 0 }}>
                  <IconButton icon="chevron-up" label="Move up" disabled={i === 0} onPress={() => move(i, -1)} color={colors.muted} size={18} />
                  <IconButton icon="chevron-down" label="Move down" disabled={i === items.length - 1} onPress={() => move(i, 1)} color={colors.muted} size={18} />
                  <IconButton icon="trash-outline" label={`Remove ${ex?.name ?? "exercise"}`} onPress={() => setItems((xs) => xs.filter((_, j) => j !== i))} color={colors.faint} size={18} />
                </Row>
              </Row>
              <MiniStepper label="Sets" value={it.sets} min={1} max={10} onChange={(v) => patch(i, { sets: v })} />
              <MiniStepper label={seconds ? "Seconds from" : "Reps from"} value={it.repMin} min={1} max={it.repMax} step={seconds ? 5 : 1}
                onChange={(v) => patch(i, { repMin: v })} />
              <MiniStepper label={seconds ? "Seconds to" : "Reps to"} value={it.repMax} min={it.repMin} max={100} step={seconds ? 5 : 1}
                onChange={(v) => patch(i, { repMax: v })} />
            </Card>
          );
        })}

        {items.length ? <Button title="Add exercise" icon="add" variant="secondary" onPress={() => setPicker(true)} /> : null}
        {error ? <T color={colors.danger}>{error}</T> : null}
        <Button title={isNew ? "Create workout" : "Save changes"} icon="checkmark" onPress={save} loading={saving} disabled={!name.trim() || !items.length} />
        {!isNew ? <Button title="Delete this workout" icon="trash-outline" variant="danger" onPress={remove} /> : null}
        <T variant="small" color={colors.faint}>LiftIQ suggests the weight for each exercise from your last session, like it does for programs.</T>
      </Screen>
      <ExercisePicker visible={picker} onPick={add} onClose={() => setPicker(false)} title="Add to workout" />
      <ExerciseSheet exercise={details} onClose={() => setDetails(null)} />
    </>
  );
}

function MiniStepper({ label, value, onChange, min, max, step = 1 }: {
  label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number;
}) {
  return (
    <Row style={{ justifyContent: "space-between" }}>
      <T variant="small" color={colors.text}>{label}</T>
      <Row style={{ gap: 4 }}>
        <IconButton icon="remove" label={`Fewer ${label.toLowerCase()}`} disabled={value - step < min} size={16} onPress={() => onChange(Math.max(min, value - step))} style={{ backgroundColor: colors.cardAlt }} />
        <T variant="h3" style={{ minWidth: 34, textAlign: "center" }}>{value}</T>
        <IconButton icon="add" label={`More ${label.toLowerCase()}`} disabled={value + step > max} size={16} onPress={() => onChange(Math.min(max, value + step))} style={{ backgroundColor: colors.cardAlt }} />
      </Row>
    </Row>
  );
}
