import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, FlatList, Modal, Pressable, TextInput, Vibration, View } from "react-native";
import { Button, Card, Input, Loading, Row, Screen, T } from "@/components/ui";
import { api, ApiError, type Exercise, type Plan, type Workout, type WorkoutExercise, type WorkoutSet } from "@/lib/api";
import { localDate } from "@/lib/date";
import { colors } from "@/lib/theme";
import { clearDraft, loadDraft, saveDraft } from "@/lib/workoutDraft";

const RIR_CYCLE: (number | null)[] = [null, 0, 1, 2, 3, 4];
/** Wall-clock time; only called from event handlers and timers. */
const clock = () => Date.now();

export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [workout, setWorkout] = useState<Workout | null>(null);
  const [exercises, setExercises] = useState<Map<string, Exercise>>(new Map());
  const [notes, setNotes] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [restEnd, setRestEnd] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [failures, setFailures] = useState(0); // failed saves in a row; drives the retry timer
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Newest edits the server hasn't confirmed yet (also kept on the phone as a draft). */
  const pending = useRef<WorkoutExercise[] | null>(null);
  /** Saves run one at a time, so an older save can't overwrite a newer one. */
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  const finished = !!workout?.finishedAt;

  useEffect(() => {
    (async () => {
      try {
        const [{ workout: w }, { exercises: list }] = await Promise.all([
          api<{ workout: Workout }>("GET", `/workouts/${id}`),
          api<{ exercises: Exercise[] }>("GET", "/exercises"),
        ]);
        // Recover edits that never reached the server (bad signal, or the app was closed).
        const draft = await loadDraft(id);
        if (draft && w.finishedAt) void clearDraft(id);
        const recovered = draft && !w.finishedAt ? draft : null;
        if (recovered) {
          pending.current = recovered;
          setFailures(1); // let the retry timer send it
        }
        setWorkout(recovered ? { ...w, exercises: recovered } : w);
        setExercises(new Map(list.map((e) => [e.id, e])));
        if (!w.finishedAt && w.programId) {
          // Progression notes for each planned exercise.
          const plan = await api<Plan>("GET", `/workouts/next?date=${localDate()}`).catch(() => null);
          if (plan && plan.dayName === w.dayName) setNotes(new Map(plan.exercises.map((e) => [e.exerciseId, e.suggestion.note])));
        }
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, [id]);

  // Rest timer tick.
  useEffect(() => {
    if (!restEnd) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= restEnd) { Vibration.vibrate(400); setRestEnd(null); }
    }, 500);
    return () => clearInterval(t);
  }, [restEnd]);

  /** Sends the newest edits. They stay pending (and on the phone) until the server confirms them. */
  const flush = useCallback((finishWith?: WorkoutExercise[]) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const run = async () => {
      const exs = pending.current ?? finishWith;
      if (!exs) return null;
      const r = await api<{ workout: Workout; prs: { name: string; e1rm: number; previous: number }[] }>("PUT", `/workouts/${id}`, { exercises: exs, finish: !!finishWith });
      if (pending.current === exs) pending.current = null;
      if (!pending.current) await clearDraft(id);
      return r;
    };
    const p = saving.current.then(run);
    saving.current = p.catch(() => {});
    return p;
  }, [id]);

  const autosave = useCallback(async () => {
    try {
      await flush();
      setFailures(0);
      setError(null);
    } catch (e) {
      // Retry connection and server problems; anything else (e.g. an invalid value) needs the user to fix it.
      const retry = e instanceof ApiError && (e.status === 0 || e.status === 429 || e.status >= 500);
      setFailures((n) => (retry ? n + 1 : 0));
      setError(retry ? "Not saved yet. Your sets are safe on this phone and we'll keep trying." : (e as Error).message);
    }
  }, [flush]);

  useEffect(() => {
    if (!failures) return;
    const t = setTimeout(() => void autosave(), Math.min(30, failures * 5 - 4) * 1000);
    return () => clearTimeout(t);
  }, [failures, autosave]);

  // Save any unsaved changes when leaving the screen. If that fails, the draft is sent next time it's opened.
  useEffect(() => () => { if (pending.current) flush().catch(() => {}); }, [flush]);

  const update = (fn: (exs: WorkoutExercise[]) => WorkoutExercise[]) => {
    if (!workout) return;
    const exs = fn(pending.current ?? workout.exercises);
    pending.current = exs;
    setWorkout({ ...workout, exercises: exs });
    void saveDraft(id, exs);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void autosave(), 800);
  };

  const setField = (ei: number, si: number, patch: Partial<WorkoutSet>) =>
    update((exs) => exs.map((e, i) => (i !== ei ? e : { ...e, sets: e.sets.map((s, j) => (j === si ? { ...s, ...patch } : s)) })));

  const toggleDone = (ei: number, si: number) => {
    const s = workout!.exercises[ei].sets[si];
    setField(ei, si, { done: !s.done });
    if (!s.done) {
      const compound = exercises.get(workout!.exercises[ei].exerciseId)?.compound;
      const t = clock();
      setRestEnd(t + (compound ? 150 : 90) * 1000);
      setNow(t);
    }
  };

  const addSet = (ei: number) =>
    update((exs) => exs.map((e, i) => {
      if (i !== ei) return e;
      const last = e.sets.at(-1);
      return { ...e, sets: [...e.sets, { weight: last?.weight ?? 0, reps: last?.reps ?? e.repMin ?? 8, rir: null, done: false }] };
    }));

  const removeSet = (ei: number, si: number) =>
    update((exs) => exs.map((e, i) => (i !== ei ? e : { ...e, sets: e.sets.filter((_, j) => j !== si) })));

  const removeExercise = (ei: number) =>
    Alert.alert("Remove exercise?", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => update((exs) => exs.filter((_, i) => i !== ei)) },
    ]);

  const addExercise = (ex: Exercise) => {
    update((exs) => [...exs, { exerciseId: ex.id, repMin: 8, repMax: 12, sets: [{ weight: 0, reps: 10, rir: null, done: false }] }]);
    setPicker(false);
  };

  async function finish() {
    const doneSets = workout!.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
    if (doneSets === 0) return Alert.alert("No sets completed", "Tick the ✓ next to each set you finish.");
    setFinishing(true);
    try {
      const r = await flush(workout!.exercises);
      setFailures(0);
      const prs = r?.prs ?? [];
      Alert.alert(
        prs.length ? "New PRs! 🎉" : "Workout saved 💪",
        prs.length ? prs.map((p) => `${p.name}: ${p.e1rm} kg e1RM (was ${p.previous})`).join("\n") : `${doneSets} sets logged. Recovery and next session are updated.`,
        [{ text: "OK", onPress: () => router.back() }],
      );
    } catch (e) {
      setFailures((n) => n + 1); // keep retrying the sets in the background
      Alert.alert("Couldn't save", (e as Error).message);
    } finally {
      setFinishing(false);
    }
  }

  async function discard() {
    Alert.alert("Discard workout?", "This deletes the whole workout.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Discard", style: "destructive", onPress: async () => {
          pending.current = null;
          if (saveTimer.current) clearTimeout(saveTimer.current);
          setFailures(0);
          await clearDraft(id);
          await api("DELETE", `/workouts/${id}`).catch(() => {});
          router.back();
        },
      },
    ]);
  }

  if (!workout) return <Loading error={error} />;
  const restLeft = restEnd ? Math.max(0, Math.ceil((restEnd - now) / 1000)) : 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: workout.dayName ?? "Workout" }} />
      {restEnd ? (
        <Row style={{ backgroundColor: colors.primaryDark, padding: 12, justifyContent: "space-between" }}>
          <T variant="h3">Rest {Math.floor(restLeft / 60)}:{String(restLeft % 60).padStart(2, "0")}</T>
          <Row>
            <Button title="+30s" variant="secondary" style={{ height: 36 }} onPress={() => setRestEnd((e) => (e ?? clock()) + 30000)} />
            <Button title="Skip" variant="secondary" style={{ height: 36 }} onPress={() => setRestEnd(null)} />
          </Row>
        </Row>
      ) : null}
      <Screen>
        {error ? <T color={colors.danger}>{error}</T> : null}
        {!finished ? <T variant="small">Enter what you actually lifted, set RIR (reps you had left in the tank), then tick ✓.</T> : null}
        {workout.exercises.map((e, ei) => {
          const ex = exercises.get(e.exerciseId);
          return (
            <Card key={`${e.exerciseId}-${ei}`}>
              <Row style={{ justifyContent: "space-between" }}>
                <View style={{ flex: 1 }}>
                  <T variant="h3">{ex?.name ?? e.exerciseId}</T>
                  {e.repMin ? <T variant="small">Target {e.repMin}-{e.repMax} reps</T> : null}
                </View>
                {!finished ? <Pressable onPress={() => removeExercise(ei)} hitSlop={10}><Ionicons name="trash-outline" size={18} color={colors.faint} /></Pressable> : null}
              </Row>
              {notes.get(e.exerciseId) ? <T variant="small" color={colors.accent}>{notes.get(e.exerciseId)}</T> : null}
              <Row style={{ paddingTop: 4 }}>
                <T variant="label" style={{ width: 28 }}>Set</T>
                <T variant="label" style={{ flex: 1 }}>kg</T>
                <T variant="label" style={{ flex: 1 }}>Reps</T>
                <T variant="label" style={{ width: 52, textAlign: "center" }}>RIR</T>
                <View style={{ width: 40 }} />
              </Row>
              {e.sets.map((s, si) => (
                <Row key={si} style={{ opacity: s.done ? 1 : 0.85 }}>
                  <Pressable style={{ width: 28 }} onLongPress={() => !finished && removeSet(ei, si)}>
                    <T color={s.done ? colors.primary : colors.muted}>{si + 1}</T>
                  </Pressable>
                  <NumberBox value={s.weight} onChange={(v) => setField(ei, si, { weight: v })} decimal editable={!finished} />
                  <NumberBox value={s.reps} onChange={(v) => setField(ei, si, { reps: Math.round(v) })} editable={!finished} />
                  <Pressable
                    disabled={finished}
                    onPress={() => setField(ei, si, { rir: RIR_CYCLE[(RIR_CYCLE.indexOf(s.rir ?? null) + 1) % RIR_CYCLE.length] })}
                    style={{ width: 52, height: 40, borderRadius: 8, backgroundColor: colors.cardAlt, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border }}
                  >
                    <T>{s.rir ?? "–"}</T>
                  </Pressable>
                  <Pressable
                    disabled={finished}
                    onPress={() => toggleDone(ei, si)}
                    style={{ width: 40, height: 40, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: s.done ? colors.primary : colors.cardAlt, borderWidth: 1, borderColor: s.done ? colors.primary : colors.border }}
                  >
                    <Ionicons name="checkmark" size={20} color={s.done ? "#05210F" : colors.faint} />
                  </Pressable>
                </Row>
              ))}
              {!finished ? <Button title="+ Add set" variant="ghost" style={{ height: 36 }} onPress={() => addSet(ei)} /> : null}
            </Card>
          );
        })}
        {!finished ? (
          <>
            <Button title="+ Add exercise" variant="secondary" onPress={() => setPicker(true)} />
            <Button title="Finish workout" onPress={finish} loading={finishing} />
            <Button title="Discard workout" variant="danger" onPress={discard} />
          </>
        ) : (
          <T variant="small">Completed workout. Long-press a set number to remove it (in-progress workouts only).</T>
        )}
      </Screen>
      <ExercisePicker visible={picker} exercises={[...exercises.values()]} onPick={addExercise} onClose={() => setPicker(false)} />
    </View>
  );
}

/** Numeric input: shows the parent's value, but keeps what the user is typing (e.g. "72.") while focused. */
function NumberBox({ value, onChange, decimal, editable }: { value: number; onChange: (v: number) => void; decimal?: boolean; editable: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = value ? String(value) : "";
  return (
    <TextInput
      value={draft ?? shown}
      onFocus={() => setDraft(shown)}
      onBlur={() => setDraft(null)}
      editable={editable}
      keyboardType={decimal ? "decimal-pad" : "number-pad"}
      selectTextOnFocus
      placeholder="0"
      placeholderTextColor={colors.faint}
      onChangeText={(t) => {
        setDraft(t);
        const n = Number(t.replace(",", "."));
        if (!Number.isNaN(n)) onChange(n);
      }}
      style={{ flex: 1, height: 40, borderRadius: 8, backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border, color: colors.text, fontSize: 16, textAlign: "center" }}
    />
  );
}

function ExercisePicker({ visible, exercises, onPick, onClose }: { visible: boolean; exercises: Exercise[]; onPick: (e: Exercise) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return exercises.filter((e) => !s || e.name.toLowerCase().includes(s) || e.primary.some((m) => m.includes(s)));
  }, [q, exercises]);
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: 16, gap: 12 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <T variant="h2">Add exercise</T>
          <Button title="Close" variant="ghost" onPress={onClose} />
        </Row>
        <Input placeholder="Search (e.g. curl, chest)" value={q} onChangeText={setQ} autoFocus />
        <FlatList
          data={list}
          keyExtractor={(e) => e.id}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <Pressable onPress={() => onPick(item)} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <T>{item.name}</T>
              <T variant="small">{item.primary.join(", ")} · {item.equipment}</T>
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}
