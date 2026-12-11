import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Animated, Easing, Modal, TextInput, Vibration, View } from "react-native";
import { ExerciseFigure } from "@/components/ExerciseFigure";
import { ExercisePicker, ExerciseSheet } from "@/components/ExercisePicker";
import { Button, Card, EmptyState, IconButton, Input, ListRow, Loading, Row, Screen, Sheet, T, Tap } from "@/components/ui";
import { api, ApiError, type Exercise, type Plan, type Workout, type WorkoutExercise, type WorkoutSet } from "@/lib/api";
import { localDate, prettyDate } from "@/lib/date";
import { targetsText } from "@/lib/exercises";
import { useToast } from "@/lib/toast";
import { haptic } from "@/lib/haptics";
import { cancelRestAlert, scheduleRestAlert } from "@/lib/reminders";
import { BAR, plateColor, platesPerSide, warmupSets } from "@/lib/plates";
import { useReducedMotion } from "@/lib/motion";
import { colors } from "@/lib/theme";
import { clearDraft, loadDraft, saveDraft } from "@/lib/workoutDraft";

interface LastSets { date: string; sets: { weight: number; reps: number; rir: number | null }[] }
interface Pr { name: string; e1rm: number; previous: number }

const RIR_CYCLE: (number | null)[] = [null, 0, 1, 2, 3, 4];
/** Wall-clock time; only called from event handlers and timers. */
const clock = () => Date.now();

export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const [details, setDetails] = useState<Exercise | null>(null);
  /** Which exercise's ⋯ menu / plate / warm-up / note sheet is open (index), if any. */
  const [menuFor, setMenuFor] = useState<number | null>(null);
  const [platesFor, setPlatesFor] = useState<number | null>(null);
  const [warmupFor, setWarmupFor] = useState<number | null>(null);
  const [noteFor, setNoteFor] = useState<number | null>(null);
  /** The user's own notes per exercise ("seat height 4"), kept across workouts. */
  const [userNotes, setUserNotes] = useState<Record<string, string>>({});
  const [saveOpen, setSaveOpen] = useState(false);
  const [workout, setWorkout] = useState<Workout | null>(null);
  const [exercises, setExercises] = useState<Map<string, Exercise>>(new Map());
  const [notes, setNotes] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [restEnd, setRestEnd] = useState<number | null>(null);
  const [restTotal, setRestTotal] = useState(90_000);
  const [last, setLast] = useState<Record<string, LastSets>>({});
  const [done, setDone] = useState<{ prs: Pr[]; sets: number } | null>(null);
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

  useEffect(() => {
    api<{ notes: Record<string, string> }>("GET", "/exercise-notes").then((r) => setUserNotes(r.notes)).catch(() => {});
  }, []);

  // What the user lifted last time for each exercise in this workout ("Last time: 60 kg × 8").
  const exerciseIds = [...new Set(workout?.exercises.map((e) => e.exerciseId) ?? [])].sort().join(",");
  useEffect(() => {
    if (!exerciseIds || finished) return;
    api<{ last: Record<string, LastSets> }>("GET", `/stats/last-sets?ids=${exerciseIds}&exclude=${id}`)
      .then((r) => setLast(r.last)).catch(() => {});
  }, [exerciseIds, finished, id]);

  // Lock-screen alert for the end of rest: follows the timer (start, +30s, skip, finish, leaving the screen).
  useEffect(() => {
    if (restEnd) void scheduleRestAlert(restEnd);
    else void cancelRestAlert();
  }, [restEnd]);
  useEffect(() => () => { void cancelRestAlert(); }, []);

  // Rest timer tick.
  useEffect(() => {
    if (!restEnd) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= restEnd) { Vibration.vibrate([0, 250, 120, 250]); haptic.heavy(); setRestEnd(null); }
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
      haptic.success();
      // In a superset, go straight to the next exercise; rest after the last one.
      const here = workout!.exercises[ei];
      const nextInGroup = here.group && workout!.exercises[ei + 1]?.group === here.group;
      if (nextInGroup) { setRestEnd(null); return; }
      const compound = exercises.get(here.exerciseId)?.compound;
      const t = clock();
      const total = (compound ? 150 : 90) * 1000;
      setRestTotal(total);
      setRestEnd(t + total);
      setNow(t);
    } else haptic.tap();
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

  /** Moves an exercise up or down the list (dir -1 = up). */
  const moveExercise = (ei: number, dir: -1 | 1) =>
    update((exs) => {
      const j = ei + dir;
      if (j < 0 || j >= exs.length) return exs;
      const next = [...exs];
      [next[ei], next[j]] = [next[j], next[ei]];
      return next;
    });

  /** Links an exercise with the next one as a superset (or unlinks it). */
  const toggleSuperset = (ei: number) =>
    update((exs) => {
      const here = exs[ei], next = exs[ei + 1];
      if (here.group) {
        // Leaving a group; a group of one is no superset.
        const g = here.group;
        const left = exs.map((e, i) => (i === ei ? { ...e, group: undefined } : e));
        return left.filter((e) => e.group === g).length === 1 ? left.map((e) => (e.group === g ? { ...e, group: undefined } : e)) : left;
      }
      if (!next) return exs;
      const used = new Set(exs.map((e) => e.group).filter(Boolean));
      const letter = next.group ?? "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").find((l) => !used.has(l)) ?? "A";
      return exs.map((e, i) => (i === ei || i === ei + 1 ? { ...e, group: letter } : e));
    });

  /** Inserts warm-up sets before the working sets. */
  const addWarmups = (ei: number, sets: { weight: number; reps: number }[]) =>
    update((exs) => exs.map((e, i) => (i !== ei ? e : { ...e, sets: [...sets.map((w) => ({ weight: w.weight, reps: w.reps, rir: null, warmup: true, done: false })), ...e.sets.filter((x) => !x.warmup)] })));

  async function saveNote(exerciseId: string, text: string) {
    try {
      await api("PUT", `/exercise-notes/${exerciseId}`, { text });
      setUserNotes((n) => { const next = { ...n }; if (text.trim()) next[exerciseId] = text.trim(); else delete next[exerciseId]; return next; });
      toast(text.trim() ? "Note saved" : "Note removed");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  const addExercise = (ex: Exercise) => {
    update((exs) => [...exs, { exerciseId: ex.id, repMin: 8, repMax: 12, sets: [{ weight: 0, reps: 10, rir: null, done: false }] }]);
    setPicker(false);
    toast(`Added ${ex.name}`, "info");
  };

  async function finish() {
    const doneSets = workout!.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
    if (doneSets === 0) return Alert.alert("No sets completed", "Tick the ✓ next to each set you finish.");
    setFinishing(true);
    try {
      const r = await flush(workout!.exercises);
      setFailures(0);
      setRestEnd(null);
      setDone({ prs: r?.prs ?? [], sets: doneSets });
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
        <View style={{ backgroundColor: colors.primaryDark }} accessibilityLiveRegion="polite">
          <Row style={{ padding: 12, justifyContent: "space-between" }}>
            <Row>
              <Ionicons name="timer-outline" size={22} color={colors.text} />
              <T variant="h3" accessibilityLabel={`Rest, ${restLeft} seconds left`}>Rest {Math.floor(restLeft / 60)}:{String(restLeft % 60).padStart(2, "0")}</T>
            </Row>
            <Row>
              <Button title="+30s" variant="secondary" style={{ height: 36 }} onPress={() => { setRestEnd((e) => (e ?? clock()) + 30000); setRestTotal((t) => t + 30000); }} />
              <Button title="Skip" variant="secondary" style={{ height: 36 }} onPress={() => setRestEnd(null)} />
            </Row>
          </Row>
          <View style={{ height: 4, backgroundColor: "rgba(0,0,0,0.25)" }}>
            <View style={{ height: 4, width: `${Math.max(0, Math.min(100, (restLeft * 1000 / restTotal) * 100))}%`, backgroundColor: colors.primary }} />
          </View>
        </View>
      ) : null}
      <Screen>
        {error ? <T color={colors.danger}>{error}</T> : null}
        {!finished ? <T variant="small">Enter what you actually lifted, tap RIR to set how many reps you had left in the tank, then tick ✓. Tap an exercise to see how to do it; long-press a set number to remove that set.</T> : null}
        {!workout.exercises.length && !finished ? (
          <Card><EmptyState icon="barbell-outline" title="No exercises yet" text="Add your first exercise to start logging sets." action={{ title: "Add exercise", icon: "add", onPress: () => setPicker(true) }} /></Card>
        ) : null}
        {workout.exercises.map((e, ei) => {
          const ex = exercises.get(e.exerciseId);
          return (
            <Card key={`${e.exerciseId}-${ei}`} style={e.group ? { borderColor: colors.accent + "88", borderLeftWidth: 3 } : undefined}>
              {e.group ? (
                <Row style={{ gap: 6 }}>
                  <Ionicons name="link" size={14} color={colors.accent} />
                  <T variant="label" color={colors.accent}>Superset {e.group}{workout.exercises[ei + 1]?.group === e.group ? " · no rest, go to the next exercise" : " · rest after this one"}</T>
                </Row>
              ) : null}
              <Row style={{ justifyContent: "space-between" }}>
                <Tap
                  onPress={() => ex && setDetails(ex)} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}
                  accessibilityRole="button" accessibilityLabel={`${ex?.name ?? "Exercise"}. Shows how to do it.`}
                >
                  {ex ? <ExerciseFigure exercise={ex} size={44} animate={false} /> : null}
                  <View style={{ flex: 1 }}>
                    <T variant="h3">{ex?.name ?? e.exerciseId}</T>
                    {ex ? <T variant="small" color={colors.primary} numberOfLines={1}>{targetsText(ex)}</T> : null}
                    {e.repMin ? <T variant="small">Target {e.repMin}-{e.repMax} reps</T> : null}
                  </View>
                </Tap>
                <IconButton icon="ellipsis-horizontal" label={`More for ${ex?.name ?? "exercise"}`} onPress={() => setMenuFor(ei)} color={colors.muted} size={20} style={{ backgroundColor: colors.cardAlt }} />
              </Row>
              {!finished && last[e.exerciseId] ? (
                <View style={{ backgroundColor: colors.cardAlt, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 }}>
                  <T variant="small">
                    <T variant="small" color={colors.text}>Last time</T> ({prettyDate(last[e.exerciseId].date)}): {last[e.exerciseId].sets.map((x) => `${x.weight}×${x.reps}`).join(" · ")}
                  </T>
                </View>
              ) : null}
              {userNotes[e.exerciseId] ? (
                <Tap onPress={() => setNoteFor(ei)} accessibilityRole="button" accessibilityLabel={`Your note: ${userNotes[e.exerciseId]}. Tap to edit.`}>
                  <Row style={{ gap: 6, alignItems: "flex-start" }}>
                    <Ionicons name="pin" size={13} color={colors.warn} style={{ marginTop: 2 }} />
                    <T variant="small" color={colors.text} style={{ flex: 1 }}>{userNotes[e.exerciseId]}</T>
                  </Row>
                </Tap>
              ) : null}
              {notes.get(e.exerciseId) ? <T variant="small" color={colors.accent}>{notes.get(e.exerciseId)}</T> : null}
              <Row style={{ paddingTop: 4 }}>
                <T variant="label" style={{ width: 28 }}>Set</T>
                <T variant="label" style={{ flexGrow: 1, flexBasis: 0, textAlign: "center" }}>kg</T>
                <T variant="label" style={{ flexGrow: 1, flexBasis: 0, textAlign: "center" }}>Reps</T>
                <T variant="label" style={{ width: 52, textAlign: "center" }}>RIR</T>
                <View style={{ width: 42 }} />
              </Row>
              {e.sets.map((s, si) => {
                const number = s.warmup ? "W" : String(e.sets.slice(0, si + 1).filter((x) => !x.warmup).length);
                return (
                <Row key={si} style={{ opacity: s.warmup ? 0.7 : s.done ? 1 : 0.85 }}>
                  <Tap style={{ width: 28 }} onLongPress={() => !finished && removeSet(ei, si)} accessibilityLabel={`${s.warmup ? "Warm-up set" : `Set ${number}`}${finished ? "" : ". Long-press to remove"}`}>
                    <T color={s.warmup ? colors.warn : s.done ? colors.primary : colors.muted} style={{ fontWeight: "700" }}>{number}</T>
                  </Tap>
                  <NumberBox value={s.weight} onChange={(v) => setField(ei, si, { weight: v })} decimal editable={!finished} />
                  <NumberBox value={s.reps} onChange={(v) => setField(ei, si, { reps: Math.round(v) })} editable={!finished} />
                  <Tap
                    disabled={finished}
                    accessibilityRole="button"
                    accessibilityLabel={`Reps in reserve: ${s.rir ?? "not set"}. Tap to change.`}
                    onPress={() => { haptic.select(); setField(ei, si, { rir: RIR_CYCLE[(RIR_CYCLE.indexOf(s.rir ?? null) + 1) % RIR_CYCLE.length] }); }}
                    style={{ width: 52, height: 42, borderRadius: 10, backgroundColor: colors.cardAlt, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border }}
                  >
                    <T>{s.rir ?? "–"}</T>
                  </Tap>
                  <SetCheck done={!!s.done} disabled={finished} onPress={() => toggleDone(ei, si)} label={`${s.warmup ? "Warm-up" : `Set ${number}`}: ${s.weight} kilograms for ${s.reps} reps`} />
                </Row>
                );
              })}
              {!finished ? <Button title="Add set" icon="add" variant="ghost" style={{ height: 36 }} onPress={() => addSet(ei)} /> : null}
            </Card>
          );
        })}
        {!finished ? (
          <>
            <Button title="Add exercise" icon="add" variant="secondary" onPress={() => setPicker(true)} />
            <Button title="Finish workout" icon="flag" onPress={finish} loading={finishing} />
            <Button title="Discard workout" icon="trash-outline" variant="danger" onPress={discard} />
          </>
        ) : (
          <>
            <Button title="Save as one of my workouts" icon="bookmark-outline" variant="secondary" onPress={() => setSaveOpen(true)} />
            <T variant="small">Completed workout. Save it to repeat the same exercises any time from the Train tab.</T>
          </>
        )}
      </Screen>
      <Celebration result={done} onClose={() => { setDone(null); router.back(); }}
        onShare={(p) => { setDone(null); router.replace(`/share?kind=pr&name=${encodeURIComponent(p.name)}&e1rm=${p.e1rm}&previous=${p.previous}`); }} />
      <ExercisePicker visible={picker} onPick={addExercise} onClose={() => setPicker(false)} />
      <ExerciseSheet exercise={details} onClose={() => setDetails(null)} />
      {menuFor != null && workout.exercises[menuFor] ? (() => {
        const ei = menuFor, e = workout.exercises[ei], ex = exercises.get(e.exerciseId);
        const close = (then?: () => void) => { setMenuFor(null); if (then) setTimeout(then, 250); };
        return (
          <Sheet visible onClose={() => close()} title={ex?.name ?? "Exercise"}>
            <View>
              {!finished ? <ListRow first icon="flame-outline" label="Warm-up sets" detail="Ramp up to your first working weight" onPress={() => close(() => setWarmupFor(ei))} /> : null}
              {ex?.equipment === "barbell" ? <ListRow first={finished} icon="disc-outline" label="Plate calculator" detail="Which plates to load on each side" onPress={() => close(() => setPlatesFor(ei))} /> : null}
              {!finished && (e.group || workout.exercises[ei + 1]) ? (
                <ListRow icon={e.group ? "unlink-outline" : "link-outline"} label={e.group ? "Remove from superset" : "Superset with the next exercise"}
                  detail={e.group ? undefined : `Pairs it with ${exercises.get(workout.exercises[ei + 1].exerciseId)?.name ?? "the next one"}, no rest between`}
                  onPress={() => close(() => toggleSuperset(ei))} />
              ) : null}
              <ListRow first={finished && ex?.equipment !== "barbell"} icon="pin-outline" label={userNotes[e.exerciseId] ? "Edit your note" : "Add a note"} detail="Seat height, grip, cues: shown every time" onPress={() => close(() => setNoteFor(ei))} />
              <ListRow icon="stats-chart-outline" label="History & records" onPress={() => close(() => router.push(`/exercise/${e.exerciseId}`))} />
              {!finished && ei > 0 ? <ListRow icon="arrow-up" label="Move up" onPress={() => close(() => moveExercise(ei, -1))} /> : null}
              {!finished && ei < workout.exercises.length - 1 ? <ListRow icon="arrow-down" label="Move down" onPress={() => close(() => moveExercise(ei, 1))} /> : null}
              {!finished ? <ListRow danger icon="trash-outline" label="Remove exercise" onPress={() => close(() => removeExercise(ei))} /> : null}
            </View>
          </Sheet>
        );
      })() : null}
      <PlateSheet
        exercise={platesFor != null ? workout.exercises[platesFor] : null}
        name={platesFor != null ? exercises.get(workout.exercises[platesFor]?.exerciseId)?.name ?? "" : ""}
        onClose={() => setPlatesFor(null)} />
      <WarmupSheet
        exercise={warmupFor != null ? workout.exercises[warmupFor] : null}
        info={warmupFor != null ? exercises.get(workout.exercises[warmupFor]?.exerciseId) ?? null : null}
        onClose={() => setWarmupFor(null)}
        onAdd={(sets) => { if (warmupFor != null) addWarmups(warmupFor, sets); setWarmupFor(null); toast(`Added ${sets.length} warm-up sets`); }} />
      <NoteSheet
        name={noteFor != null ? exercises.get(workout.exercises[noteFor]?.exerciseId)?.name ?? "" : ""}
        initial={noteFor != null ? userNotes[workout.exercises[noteFor]?.exerciseId] ?? "" : ""}
        visible={noteFor != null}
        onClose={() => setNoteFor(null)}
        onSave={(text) => { if (noteFor != null) void saveNote(workout.exercises[noteFor].exerciseId, text); setNoteFor(null); }} />
      <SaveRoutineSheet visible={saveOpen} workout={workout} onClose={() => setSaveOpen(false)} onSaved={() => { setSaveOpen(false); toast("Saved to My workouts"); }} />
    </View>
  );
}

/** The ✓ button for a set: pops when ticked. */
function SetCheck({ done, disabled, onPress, label }: { done: boolean; disabled: boolean; onPress: () => void; label: string }) {
  const reduced = useReducedMotion();
  const scale = useState(() => new Animated.Value(1))[0];
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!done || reduced) return;
    scale.setValue(0.6);
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 14 }).start();
  }, [done, reduced, scale]);
  return (
    <Tap disabled={disabled} onPress={onPress} hitSlop={6} accessibilityRole="checkbox" accessibilityState={{ checked: done, disabled }} accessibilityLabel={label}>
      <Animated.View style={{ width: 42, height: 42, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: done ? colors.primary : colors.cardAlt, borderWidth: 1, borderColor: done ? colors.primary : colors.border, transform: [{ scale }] }}>
        <Ionicons name="checkmark" size={22} color={done ? colors.onPrimary : colors.faint} />
      </Animated.View>
    </Tap>
  );
}

/** Shown when a workout is finished: a trophy for new records, otherwise a flexed arm. */
function Celebration({ result, onClose, onShare }: { result: { prs: Pr[]; sets: number } | null; onClose: () => void; onShare: (pr: Pr) => void }) {
  const reduced = useReducedMotion();
  const pop = useState(() => new Animated.Value(0))[0];
  const fade = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (!result) return;
    haptic.success();
    pop.setValue(reduced ? 1 : 0);
    fade.setValue(reduced ? 1 : 0);
    if (reduced) return;
    Animated.parallel([
      Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 8, bounciness: 14 }),
      Animated.timing(fade, { toValue: 1, duration: 400, delay: 150, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
  }, [result, pop, fade, reduced]);
  if (!result) return null;
  const pr = result.prs.length > 0;
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: colors.overlay, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <View style={{ width: "100%", backgroundColor: colors.surface, borderRadius: 28, borderWidth: 1, borderColor: colors.surfaceBorder, borderTopColor: colors.highlight, padding: 24, gap: 12, alignItems: "center" }} accessibilityViewIsModal>
          <Animated.View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center", transform: [{ scale: pop }, { rotate: pop.interpolate({ inputRange: [0, 1], outputRange: ["-20deg", "0deg"] }) }] }}>
            <T style={{ fontSize: 48, lineHeight: 58 }}>{pr ? "🏆" : "💪"}</T>
          </Animated.View>
          <T variant="h1" style={{ textAlign: "center" }}>{pr ? (result.prs.length > 1 ? `${result.prs.length} new PRs!` : "New PR!") : "Workout done!"}</T>
          <Animated.View style={{ opacity: fade, alignSelf: "stretch", gap: 8 }}>
            {pr ? result.prs.map((p) => (
              <Row key={p.name} style={{ justifyContent: "space-between", backgroundColor: colors.cardAlt, borderRadius: 12, padding: 12 }}>
                <T style={{ flex: 1 }} numberOfLines={1}>{p.name}</T>
                <T color={colors.primary} style={{ fontWeight: "700" }}>{p.e1rm} kg</T>
                <T variant="small">was {p.previous}</T>
              </Row>
            )) : null}
            <T variant="small" style={{ textAlign: "center" }}>
              {result.sets} sets logged.{pr ? " Estimated 1-rep max from your best set." : ""} Your recovery and next session are updated.
            </T>
          </Animated.View>
          {pr ? <Button title="Share my PR" icon="share-social" onPress={() => onShare(result.prs[0])} style={{ alignSelf: "stretch", marginTop: 4 }} /> : null}
          <Button title="Done" variant={pr ? "secondary" : "primary"} onPress={onClose} style={{ alignSelf: "stretch", marginTop: pr ? 0 : 4 }} />
        </View>
      </View>
    </Modal>
  );
}

/** Numeric input: shows the parent's value, but keeps what the user is typing (e.g. "72.") while focused. */
function NumberBox({ value, onChange, decimal, editable }: { value: number; onChange: (v: number) => void; decimal?: boolean; editable: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = value ? String(value) : "";
  return (
    <TextInput
      accessibilityLabel={decimal ? "Weight in kilograms" : "Reps"}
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
      // flexBasis/minWidth 0: share the row evenly (text boxes otherwise insist on a default width)
      style={{ flexGrow: 1, flexBasis: 0, minWidth: 0, height: 42, borderRadius: 10, backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border, color: colors.text, fontSize: 16, fontWeight: "600", textAlign: "center" }}
    />
  );
}

/** Saves a finished workout's exercises (sets and rep targets) as a routine to repeat later. */
function SaveRoutineSheet({ visible, workout, onClose, onSaved }: { visible: boolean; workout: Workout; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(workout.dayName ?? "My workout");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api("POST", "/routines", {
        name: name.trim(),
        exercises: workout.exercises.map((e) => {
          const working = e.sets.filter((s) => !s.warmup).length || 3;
          const repMin = e.repMin ?? 8;
          return { exerciseId: e.exerciseId, group: e.group ?? undefined, sets: Math.min(10, working), repMin, repMax: Math.max(repMin, e.repMax ?? 12) };
        }),
      });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet visible={visible} onClose={onClose} title="Save as my workout">
      <Input label="Name" value={name} onChangeText={setName} placeholder="e.g. Push day" maxLength={60} />
      <T variant="small">{workout.exercises.length} exercise{workout.exercises.length === 1 ? "" : "s"}. You can change them later in Train → My workouts.</T>
      {error ? <T color={colors.danger}>{error}</T> : null}
      <Button title="Save" icon="bookmark" onPress={save} loading={busy} disabled={!name.trim() || !workout.exercises.length} />
    </Sheet>
  );
}

/** The plates to load on each side, for every weight used in this exercise. */
function PlateSheet({ exercise, name, onClose }: { exercise: WorkoutExercise | null; name: string; onClose: () => void }) {
  const [shown, setShown] = useState<WorkoutExercise | null>(exercise);
  if (exercise && exercise !== shown) setShown(exercise);
  const e = exercise ?? shown;
  const weights = e ? [...new Set(e.sets.map((s) => s.weight).filter((w) => w > 0))].sort((a, b) => a - b) : [];
  return (
    <Sheet visible={!!exercise} onClose={onClose} title={`Plates · ${name}`}>
      <T variant="small">Per side of a {BAR} kg bar. Collars not counted.</T>
      {weights.length ? weights.map((w) => {
        const { plates, leftover } = platesPerSide(w);
        return (
          <View key={w} style={{ gap: 6, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
            <Row style={{ justifyContent: "space-between" }}>
              <T variant="h3">{w} kg</T>
              <T variant="small">{w < BAR ? "Lighter than the bar" : plates.length ? plates.join(" + ") + " kg each side" : "Empty bar"}</T>
            </Row>
            {w >= BAR ? (
              <View style={{ flexDirection: "row", gap: 2, alignItems: "center" }} accessible accessibilityLabel={`${plates.join(", ")} kilogram plates on each side`}>
                <View style={{ width: 34, height: 6, borderRadius: 3, backgroundColor: colors.muted }} />
                {plates.map((p, i) => (
                  <View key={i} style={{ width: p >= 10 ? 12 : 8, height: 18 + Math.min(42, p * 1.6), borderRadius: 3, backgroundColor: plateColor(p), alignItems: "center", justifyContent: "center" }} />
                ))}
                <View style={{ width: 10, height: 6, borderRadius: 3, backgroundColor: colors.muted }} />
              </View>
            ) : null}
            {leftover > 0 ? <T variant="small" color={colors.warn}>Can&apos;t make exactly: {leftover} kg per side short with standard plates.</T> : null}
          </View>
        );
      }) : <T>Enter a weight for a set first.</T>}
    </Sheet>
  );
}

/** Suggests warm-up sets for the first working weight and adds them. */
function WarmupSheet({ exercise, info, onClose, onAdd }: {
  exercise: WorkoutExercise | null; info: Exercise | null; onClose: () => void; onAdd: (sets: { weight: number; reps: number }[]) => void;
}) {
  const [shown, setShown] = useState<{ e: WorkoutExercise; info: Exercise | null } | null>(exercise ? { e: exercise, info } : null);
  if (exercise && exercise !== shown?.e) setShown({ e: exercise, info });
  const e = exercise ?? shown?.e;
  const ex = info ?? shown?.info;
  const working = e?.sets.find((s) => !s.warmup && s.weight > 0)?.weight ?? 0;
  const sets = e ? warmupSets(working, { barbell: ex?.equipment === "barbell", increment: ex?.increment ?? 2.5 }) : [];
  const hasWarmups = !!e?.sets.some((s) => s.warmup);
  return (
    <Sheet visible={!!exercise} onClose={onClose} title="Warm-up sets">
      {working <= 0 ? <T>Enter the weight for your first working set, then come back here.</T> : sets.length ? (
        <>
          <T variant="small">Building to {working} kg. Keep warm-ups easy, stopping well short of tiring.</T>
          {sets.map((w, i) => (
            <Row key={i} style={{ justifyContent: "space-between", paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
              <T style={{ fontWeight: "700" }} color={colors.warn}>W{i + 1}</T>
              <T variant="h3">{w.weight} kg × {w.reps}</T>
            </Row>
          ))}
          <Button title={hasWarmups ? "Replace my warm-up sets" : `Add ${sets.length} warm-up sets`} icon="flame" onPress={() => onAdd(sets)} />
        </>
      ) : <T>{working} kg is light enough to start without warm-up sets. A few easy reps of the movement are enough.</T>}
    </Sheet>
  );
}

/** Edit the note shown on this exercise every workout. */
function NoteSheet({ name, initial, visible, onClose, onSave }: { name: string; initial: string; visible: boolean; onClose: () => void; onSave: (text: string) => void }) {
  const [text, setText] = useState(initial);
  const [for_, setFor] = useState<string | null>(null);
  const key = visible ? `${name}|${initial}` : null;
  if (key && key !== for_) { setFor(key); setText(initial); }
  return (
    <Sheet visible={visible} onClose={onClose} title={`Note · ${name}`}>
      <Input value={text} onChangeText={setText} placeholder="e.g. Seat height 4, grip just outside shoulders" multiline maxLength={500}
        style={{ height: 96, paddingTop: 12, textAlignVertical: "top" }} />
      <Row>
        {initial ? <View style={{ flex: 1 }}><Button title="Remove" variant="ghost" onPress={() => onSave("")} /></View> : null}
        <View style={{ flex: 2 }}><Button title="Save note" icon="checkmark" onPress={() => onSave(text)} disabled={text.trim() === initial.trim()} /></View>
      </Row>
    </Sheet>
  );
}
