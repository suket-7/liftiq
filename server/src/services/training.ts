import { EXERCISE_BY_ID, MUSCLES, type Exercise, type Muscle } from "../data/exercises";

export interface SetLike { weight?: number | null; reps?: number | null; rir?: number | null; warmup?: boolean | null; done?: boolean | null }
export interface WorkoutLike {
  date: string;
  startedAt?: Date | null;
  finishedAt?: Date | null;
  exercises: Array<{ exerciseId: string; sets: SetLike[] }>;
}

/** A set that counts toward hypertrophy volume: done, not a warm-up, within ~4 reps of failure. */
export const isHardSet = (s: SetLike) =>
  !!s.done && !s.warmup && (s.reps ?? 0) > 0 && (s.rir == null || s.rir <= 4);

export const workingSets = (sets: SetLike[]) => sets.filter((s) => s.done && !s.warmup && (s.reps ?? 0) > 0);

/** Estimated 1-rep max (Epley), counting reps in reserve as reps you could have done. */
export function e1rm(weight: number, reps: number, rir?: number | null): number {
  if (weight <= 0 || reps <= 0) return 0;
  const effective = Math.min(reps + (rir ?? 0), 15);
  return Math.round(weight * (1 + effective / 30) * 10) / 10;
}

export function bestE1rm(sets: SetLike[]): number {
  return Math.max(0, ...workingSets(sets).map((s) => e1rm(s.weight ?? 0, s.reps ?? 0, s.rir)));
}

/** Hard sets per muscle (primary = 1 set, secondary = 0.5). */
export function setsByMuscle(workouts: WorkoutLike[]): Record<Muscle, number> {
  const out = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>;
  for (const w of workouts) {
    for (const e of w.exercises) {
      const ex = EXERCISE_BY_ID.get(e.exerciseId);
      if (!ex) continue;
      const hard = e.sets.filter(isHardSet).length;
      ex.primary.forEach((m) => (out[m] += hard));
      ex.secondary.forEach((m) => (out[m] += hard * 0.5));
    }
  }
  return out;
}

export interface Suggestion {
  weight: number | null;
  reps: number;
  action: "start" | "increase" | "repeat" | "add_rep" | "hold";
  note: string;
}

/**
 * Double progression with RIR:
 * - Hit the top of the rep range on every working set (with >= 1 rep in reserve)
 *   -> add the smallest weight jump and restart at the bottom of the range.
 * - Fell below the range -> repeat the weight (drop 5-10% if it happens twice).
 * - Otherwise -> same weight, one more rep.
 * Low readiness never increases load.
 */
export function suggestNext(
  exercise: Exercise,
  repMin: number,
  repMax: number,
  lastSets: SetLike[] | null,
  readinessBand?: "high" | "normal" | "low",
): Suggestion {
  const sets = lastSets ? workingSets(lastSets) : [];
  if (sets.length === 0) {
    return {
      weight: null,
      reps: repMax,
      action: "start",
      note: `First time: pick a weight you could lift for about ${repMax + 2} reps, and stop at ${repMax}.`,
    };
  }

  const top = Math.max(...sets.map((s) => s.weight ?? 0));
  const atTop = sets.filter((s) => (s.weight ?? 0) === top);
  const minReps = Math.min(...atTop.map((s) => s.reps ?? 0));
  const rirs = atTop.map((s) => s.rir).filter((r): r is number => r != null);
  const avgRir = rirs.length ? rirs.reduce((a, b) => a + b, 0) / rirs.length : null;
  const hitTop = atTop.every((s) => (s.reps ?? 0) >= repMax) && (avgRir === null || avgRir >= 1);

  let s: Suggestion;
  if (hitTop) {
    if (exercise.increment > 0) {
      s = { weight: top + exercise.increment, reps: repMin, action: "increase", note: `You hit ${repMax} reps on every set. Add ${exercise.increment} kg and start at ${repMin} reps.` };
    } else {
      s = { weight: top, reps: repMax + 1, action: "add_rep", note: `Top of the range reached. Add a rep, or add 2.5 kg / a harder variation.` };
    }
  } else if (minReps < repMin) {
    s = { weight: top, reps: repMin, action: "repeat", note: `Below ${repMin} reps last time. Repeat ${top} kg; if it happens again, drop 5-10%.` };
  } else {
    s = { weight: top, reps: Math.min(repMax, minReps + 1), action: "add_rep", note: `Same weight, aim for ${Math.min(repMax, minReps + 1)} reps on every set.` };
  }

  if (readinessBand === "low" && s.action === "increase") {
    s = { weight: top, reps: minReps, action: "hold", note: `Low readiness today: hold ${top} kg and match last time. Push next session.` };
  }
  return s;
}
