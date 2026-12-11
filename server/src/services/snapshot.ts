import type { Types } from "mongoose";
import { EXERCISE_BY_ID } from "../data/exercises";
import { PROGRAM_BY_ID, PROGRAMS, type Program } from "../data/programs";
import { FoodLog, RecoveryLog, StepLog, WeightLog, Workout, type Nutrients, type UserDoc } from "../models";
import { addDays } from "./dates";
import { sumNutrients } from "./nutrition";
import { computeReadiness, phoneSleepLossHours, type RecoveryInput, type Readiness } from "./readiness";
import { computeTargets, type Targets } from "./targets";
import { bestE1rm, setsByMuscle, suggestNext, type Suggestion, type WorkoutLike } from "./training";
import { adaptiveTdee, weeklyRate, weightTrend, type WeightPoint } from "./weight";

type Uid = Types.ObjectId | string;

/** Nutrient totals per day for a date range (inclusive). */
export async function dailyTotals(user: Uid, from: string, to: string): Promise<Map<string, Nutrients>> {
  const logs = await FoodLog.find({ user, date: { $gte: from, $lte: to } }, { date: 1, nutrients: 1 }).lean();
  const byDate = new Map<string, Nutrients[]>();
  for (const l of logs) byDate.set(l.date, [...(byDate.get(l.date) ?? []), l.nutrients as Nutrients]);
  return new Map([...byDate].map(([d, list]) => [d, sumNutrients(list)]));
}

export async function weightData(user: Uid, date: string, days = 120) {
  const logs = await WeightLog.find({ user, date: { $gt: addDays(date, -days), $lte: date } }, { date: 1, kg: 1 }).lean();
  const points = weightTrend(logs);
  return { points, rate: weeklyRate(points, date), latest: points.at(-1) ?? null };
}

/** Targets with the latest trend weight and, when there is enough data, measured TDEE. */
export async function targetsFor(user: UserDoc, date: string, cache?: { points?: WeightPoint[]; totals?: Map<string, Nutrients> }) {
  const points = cache?.points ?? (await weightData(user._id, date)).points;
  const totals = cache?.totals ?? (await dailyTotals(user._id, addDays(date, -21), date));
  const kcalByDate = new Map([...totals].filter(([d]) => d < date).map(([d, n]) => [d, n.kcal]));
  const adaptive = adaptiveTdee(kcalByDate, points, addDays(date, -1));
  const profile = { ...(user.profile ?? {}), weightKg: points.at(-1)?.trend ?? user.profile?.weightKg };
  // Training-day calories go up once a workout is logged for the day.
  const trained = Boolean(await Workout.exists({ user: user._id, date }));
  const daysPerWeek = user.profile?.trainingDaysPerWeek || programFor(user).daysPerWeek;
  return { targets: computeTargets(profile as NonNullable<UserDoc["profile"]>, adaptive?.tdee, { trained, daysPerWeek }), adaptive };
}

export async function recentWorkouts(user: Uid, date: string, days = 28) {
  return Workout.find({ user, date: { $gt: addDays(date, -days), $lte: date } }).sort({ date: 1, startedAt: 1 }).lean();
}

export async function readinessFor(user: UserDoc, date: string, targets: Targets, workouts?: WorkoutLike[], totals?: Map<string, Nutrients>): Promise<Readiness> {
  const [recovery, ws, yesterdayTotals, hrDays] = await Promise.all([
    RecoveryLog.findOne({ user: user._id, date }).lean(),
    workouts ? Promise.resolve(workouts) : recentWorkouts(user._id, date),
    totals ? Promise.resolve(totals) : dailyTotals(user._id, addDays(date, -1), addDays(date, -1)),
    RecoveryLog.find({ user: user._id, date: { $gte: addDays(date, -14), $lt: date }, restingHr: { $gt: 0 } }, { restingHr: 1 }).lean(),
  ]);
  // Needs a few readings to be a fair "usual".
  const hrBaseline = hrDays.length >= 4 ? hrDays.reduce((n, d) => n + (d.restingHr ?? 0), 0) / hrDays.length : null;
  return computeReadiness({
    hrBaseline,
    date,
    recovery,
    workouts: ws as WorkoutLike[],
    yesterday: yesterdayTotals.get(addDays(date, -1)) ?? null,
    kcalTarget: targets.kcal,
    proteinTarget: targets.protein,
    sleepGoal: targets.sleepHours,
  });
}

export function programFor(user: UserDoc): Program {
  const chosen = user.profile?.programId ? PROGRAM_BY_ID.get(user.profile.programId) : undefined;
  if (chosen) return chosen;
  return user.profile?.experience === "beginner" ? PROGRAMS[0] : PROGRAMS[2];
}

export interface PlannedExercise { exerciseId: string; name: string; sets: number; repMin: number; repMax: number; suggestion: Suggestion }

/** The next day in the user's program, with a progression suggestion per exercise. */
export async function nextWorkout(user: UserDoc, date: string, readinessBand?: Readiness["band"]) {
  const program = programFor(user);
  const history = await Workout.find({ user: user._id, finishedAt: { $ne: null } }).sort({ date: -1, startedAt: -1 }).limit(60).lean();
  const lastInProgram = history.find((w) => w.programId === program.id);
  const lastIdx = lastInProgram ? program.days.findIndex((d) => d.name === lastInProgram.dayName) : -1;
  const day = program.days[(lastIdx + 1) % program.days.length];

  const exercises: PlannedExercise[] = day.exercises.map((pe) => {
    const ex = EXERCISE_BY_ID.get(pe.id)!;
    const last = history.find((w) => w.exercises.some((e) => e.exerciseId === pe.id));
    const lastSets = last?.exercises.find((e) => e.exerciseId === pe.id)?.sets ?? null;
    const sets = readinessBand === "low" ? Math.max(1, pe.sets - 1) : pe.sets;
    return { exerciseId: pe.id, name: ex.name, sets, repMin: pe.repMin, repMax: pe.repMax, suggestion: suggestNext(ex, pe.repMin, pe.repMax, lastSets, readinessBand) };
  });
  return { program: { id: program.id, name: program.name }, dayName: day.name, exercises };
}

/** Lifts whose best estimated 1RM in the last 3 sessions didn't beat the 3 before. */
export function stalledLifts(workouts: WorkoutLike[]): Array<{ exerciseId: string; name: string; best: number }> {
  const sessions = new Map<string, number[]>();
  for (const w of [...workouts].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const e of w.exercises) {
      const best = bestE1rm(e.sets);
      if (best > 0) sessions.set(e.exerciseId, [...(sessions.get(e.exerciseId) ?? []), best]);
    }
  }
  const out: Array<{ exerciseId: string; name: string; best: number }> = [];
  for (const [id, list] of sessions) {
    const ex = EXERCISE_BY_ID.get(id);
    if (!ex?.compound || list.length < 6) continue;
    const recent = Math.max(...list.slice(-3));
    const before = Math.max(...list.slice(-6, -3));
    if (recent <= before) out.push({ exerciseId: id, name: ex.name, best: recent });
  }
  return out;
}

function lastNightSleep(log: RecoveryInput | undefined) {
  if (!log?.sleepHours) return null;
  return Math.round((log.sleepHours - phoneSleepLossHours(log)) * 10) / 10;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Everything the dashboard and the AI coach need about a user on a given day. */
export async function buildSnapshot(user: UserDoc, date: string) {
  const [weight, totals, workouts60, steps, sleep] = await Promise.all([
    weightData(user._id, date),
    dailyTotals(user._id, addDays(date, -21), date),
    recentWorkouts(user._id, date, 60),
    StepLog.find({ user: user._id, date: { $gt: addDays(date, -7), $lte: date } }).lean(),
    RecoveryLog.find({ user: user._id, date: { $gt: addDays(date, -7), $lte: date } }).lean(),
  ]);
  const { targets, adaptive } = await targetsFor(user, date, { points: weight.points, totals });
  const workouts28 = workouts60.filter((w) => w.date > addDays(date, -28)) as WorkoutLike[];
  const readiness = await readinessFor(user, date, targets, workouts28, totals);

  // Last 7 complete days (excluding today) that have food logged.
  const past7 = [...totals].filter(([d, n]) => d < date && d >= addDays(date, -7) && n.kcal >= 300).map(([, n]) => n);
  const avg7 = past7.length ? sumNutrients(past7) : null;
  if (avg7) for (const k of Object.keys(avg7) as (keyof Nutrients)[]) avg7[k] = Math.round((avg7[k] / past7.length) * 10) / 10;

  return {
    date,
    name: user.name,
    profile: user.profile,
    /** A fast being kept today, if any. */
    fasting: user.fasting?.kind && (user.fasting.until ?? "") >= date ? user.fasting.kind : null,
    targets,
    adaptiveTdee: adaptive,
    today: totals.get(date) ?? sumNutrients([]),
    nutrition7: { loggedDays: past7.length, average: avg7 },
    readiness,
    weight: { latest: weight.latest, weeklyRate: weight.rate, recent: weight.points.slice(-14) },
    steps: { today: steps.find((s) => s.date === date)?.steps ?? null, avg7: avg(steps.filter((s) => s.date < date).map((s) => s.steps)) },
    // Night-time phone use (Android) counts as sleep lost.
    sleep: { lastNight: lastNightSleep(sleep.find((s) => s.date === date)), phoneMinutes: sleep.find((s) => s.date === date)?.phoneScreenMinutes ?? null, wakeTime: sleep.find((s) => s.date === date)?.wakeTime ?? null, avg7: avg(sleep.map((s) => s.sleepHours).filter((h): h is number => typeof h === "number")) },
    training: {
      workoutsLast14: workouts60.filter((w) => w.date > addDays(date, -14) && w.finishedAt).length,
      trainedToday: workouts60.some((w) => w.date === date && w.finishedAt),
      lastWorkoutDate: workouts60.filter((w) => w.finishedAt && w.date < date).at(-1)?.date ?? null,
      setsLast7ByMuscle: setsByMuscle(workouts60.filter((w) => w.date > addDays(date, -7)) as WorkoutLike[]),
      stalled: stalledLifts(workouts60 as WorkoutLike[]),
    },
  };
}
export type Snapshot = Awaited<ReturnType<typeof buildSnapshot>>;
