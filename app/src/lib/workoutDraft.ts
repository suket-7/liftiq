import AsyncStorage from "@react-native-async-storage/async-storage";
import type { WorkoutExercise } from "./api";

/** Workout edits not yet saved to the server, kept on the phone so bad signal or an app restart can't lose sets. */
const PREFIX = "liftiq_workout_";

// Run storage calls one at a time so an older write can't land after a newer one.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<R>(fn: () => Promise<R>, fallback: R): Promise<R> {
  const p = queue.then(fn).catch((e: Error) => { console.warn("[draft]", e.message); return fallback; });
  queue = p;
  return p;
}

export const saveDraft = (id: string, exercises: WorkoutExercise[]) =>
  enqueue(async () => { await AsyncStorage.setItem(PREFIX + id, JSON.stringify(exercises)); }, undefined);

export const loadDraft = (id: string) =>
  enqueue<WorkoutExercise[] | null>(async () => {
    const raw = await AsyncStorage.getItem(PREFIX + id);
    return raw ? (JSON.parse(raw) as WorkoutExercise[]) : null;
  }, null);

export const clearDraft = (id: string) =>
  enqueue(async () => { await AsyncStorage.removeItem(PREFIX + id); }, undefined);

/** Removes every draft (account deleted). */
export const clearDrafts = () =>
  enqueue(async () => {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(PREFIX)));
  }, undefined);
