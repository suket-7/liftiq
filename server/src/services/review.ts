import { EXERCISE_BY_ID } from "../data/exercises";
import { RecoveryLog, StepLog, WeeklyReview, Workout, type UserDoc } from "../models";
import { COACH_BUSY_PREFIX, getCoach } from "./coach";
import { addDays } from "./dates";
import { buildSnapshot, dailyTotals, programFor, weightData } from "./snapshot";
import { bestE1rm, type WorkoutLike } from "./training";

/**
 * The Sunday review: one short look back at a Monday-to-Sunday week, with the one change to make next week.
 * Written by the AI coach when it's on and the user allowed it, otherwise from rules. Saved, so it's written once.
 */

export interface WeekStats {
  weekStart: string;
  weekEnd: string;
  workouts: number;
  plannedWorkouts: number;
  sets: number;
  records: { name: string; e1rm: number }[];
  loggedDays: number;
  avgKcal: number | null;
  avgProtein: number | null;
  kcalTarget: number;
  proteinTarget: number;
  avgSleep: number | null;
  sleepGoal: number;
  avgSteps: number | null;
  stepGoal: number;
  weightChange: number | null;
  goal: string;
}

/** The week a review covers: this week on Sunday, otherwise the last full Monday-to-Sunday week. */
export function reviewWeek(today: string) {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const weekEnd = dow === 0 ? today : addDays(today, -dow);
  return { weekStart: addDays(weekEnd, -6), weekEnd };
}

const round = (n: number, step = 1) => Math.round(n / step) * step;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export async function weekStats(user: UserDoc, weekStart: string, weekEnd: string, targets: { kcal: number; protein: number; sleepHours: number; steps: number }, daysPerWeek: number): Promise<WeekStats> {
  const [workouts, earlier, totals, sleep, steps, weight, weightBefore] = await Promise.all([
    Workout.find({ user: user._id, date: { $gte: weekStart, $lte: weekEnd }, finishedAt: { $ne: null } }).lean(),
    Workout.find({ user: user._id, date: { $gte: addDays(weekStart, -90), $lt: weekStart }, finishedAt: { $ne: null } }).lean(),
    dailyTotals(user._id, weekStart, weekEnd),
    RecoveryLog.find({ user: user._id, date: { $gte: weekStart, $lte: weekEnd } }, { sleepHours: 1 }).lean(),
    StepLog.find({ user: user._id, date: { $gte: weekStart, $lte: weekEnd } }, { steps: 1 }).lean(),
    weightData(user._id, weekEnd, 30),
    weightData(user._id, addDays(weekStart, -1), 30),
  ]);

  // New best estimated 1RMs this week, compared with the 90 days before.
  const before = new Map<string, number>();
  for (const w of earlier as WorkoutLike[]) for (const e of w.exercises) before.set(e.exerciseId, Math.max(before.get(e.exerciseId) ?? 0, bestE1rm(e.sets)));
  const best = new Map<string, number>();
  for (const w of workouts as WorkoutLike[]) for (const e of w.exercises) best.set(e.exerciseId, Math.max(best.get(e.exerciseId) ?? 0, bestE1rm(e.sets)));
  const records = [...best].filter(([id, v]) => v > (before.get(id) ?? Infinity)).map(([id, v]) => ({ name: EXERCISE_BY_ID.get(id)?.name ?? id, e1rm: round(v, 0.5) }));

  const days = [...totals.values()].filter((n) => n.kcal >= 300);
  const startPoint = weightBefore.latest;
  return {
    weekStart, weekEnd,
    workouts: workouts.length,
    plannedWorkouts: daysPerWeek,
    sets: workouts.reduce((n, w) => n + w.exercises.reduce((m, e) => m + e.sets.filter((s) => s.done && !s.warmup).length, 0), 0),
    records,
    loggedDays: days.length,
    avgKcal: days.length ? round(avg(days.map((d) => d.kcal))!, 10) : null,
    avgProtein: days.length ? round(avg(days.map((d) => d.protein))!) : null,
    kcalTarget: targets.kcal,
    proteinTarget: targets.protein,
    avgSleep: avg(sleep.map((s) => s.sleepHours).filter((h): h is number => typeof h === "number")),
    sleepGoal: targets.sleepHours,
    avgSteps: steps.length ? round(avg(steps.map((s) => s.steps))!, 100) : null,
    stepGoal: targets.steps,
    weightChange: weight.latest && startPoint ? Math.round((weight.latest.trend - startPoint.trend) * 10) / 10 : null,
    goal: user.profile?.goal ?? "maintain",
  };
}

/** The rule-based review: always available, free, nothing leaves the server. */
export function ruleReview(s: WeekStats): string {
  const wins: string[] = [];
  const fixes: string[] = [];
  if (s.workouts >= s.plannedWorkouts) wins.push(`You trained ${s.workouts} times (${s.sets} hard sets), right on plan.`);
  else if (s.workouts > 0) fixes.push(`You trained ${s.workouts} of ${s.plannedWorkouts} planned days. Book your sessions into the calendar like meetings.`);
  else fixes.push("No workouts logged this week. Start with just one session: momentum beats perfection.");
  if (s.records.length) wins.push(`New records: ${s.records.map((r) => `${r.name} (~${r.e1rm} kg)`).join(", ")}.`);
  if (s.avgProtein != null) {
    if (s.avgProtein >= s.proteinTarget * 0.9) wins.push(`Protein averaged ${s.avgProtein} g, on target.`);
    else fixes.push(`Protein averaged ${s.avgProtein} g against ${s.proteinTarget} g. Add one protein-rich food to every meal: curd, paneer, eggs, dal, chicken or a scoop of whey.`);
  }
  if (s.loggedDays < 4) fixes.push(`Food was logged on ${s.loggedDays} of 7 days. Your targets get more accurate the more you log.`);
  if (s.avgSleep != null) {
    if (s.avgSleep < s.sleepGoal - 0.75) fixes.push(`Sleep averaged ${s.avgSleep.toFixed(1)} h against your ${s.sleepGoal} h goal. Try going to bed 30 minutes earlier.`);
    else wins.push(`Sleep averaged ${s.avgSleep.toFixed(1)} h.`);
  }
  if (s.weightChange != null) {
    const dir = s.weightChange > 0 ? "up" : "down";
    const onTrack = (s.goal === "cut" && s.weightChange < 0) || (s.goal === "bulk" && s.weightChange > 0) || (s.goal === "maintain" && Math.abs(s.weightChange) <= 0.3);
    (onTrack ? wins : fixes).push(`Trend weight went ${dir} ${Math.abs(s.weightChange)} kg${onTrack ? ", in line with your goal" : ""}.`);
  }
  if (s.avgSteps != null && s.avgSteps < s.stepGoal * 0.8) fixes.push(`Steps averaged ${s.avgSteps.toLocaleString("en-IN")} against ${s.stepGoal.toLocaleString("en-IN")}. A 15-minute walk after dinner closes most of that gap.`);

  const lines = [];
  if (wins.length) lines.push(`What went well:\n${wins.map((w) => `- ${w}`).join("\n")}`);
  if (fixes.length) lines.push(`Your one change for next week:\n- ${fixes[0]}`);
  if (fixes.length > 1) lines.push(`Also worth a look:\n${fixes.slice(1, 3).map((f) => `- ${f}`).join("\n")}`);
  return lines.join("\n\n") || "Not enough logged this week for a review. Log your food, workouts and sleep, and next Sunday's review will be about you.";
}

const AI_PROMPT = (s: WeekStats) => `Write my weekly review for ${s.weekStart} to ${s.weekEnd}. My week in numbers (JSON): ${JSON.stringify(s)}
Format, plain text only:
What went well:
- 2 or 3 bullets quoting my numbers
Your one change for next week:
- the single most useful, specific change, with why in one line
Keep it under 120 words. Be warm and direct, like a good coach.`;

/** The saved review for the week, writing it first if needed. */
export async function getWeeklyReview(user: UserDoc, today: string) {
  const { weekStart, weekEnd } = reviewWeek(today);
  const coach = getCoach();
  const useAi = coach.name !== "mock" && Boolean(user.aiConsentAt);
  const existing = await WeeklyReview.findOne({ user: user._id, weekStart }).lean();
  // Keep a saved review, unless it's the rule-based one and the AI is now available.
  if (existing && (existing.provider !== "mock" || !useAi)) return existing;

  const snap = await buildSnapshot(user, weekEnd);
  const daysPerWeek = user.profile?.trainingDaysPerWeek || programFor(user).daysPerWeek;
  const stats = await weekStats(user, weekStart, weekEnd, snap.targets, daysPerWeek);
  let text = ruleReview(stats);
  let provider = "mock";
  if (useAi && stats.loggedDays + stats.workouts > 0) {
    try {
      const reply = await coach.reply([{ role: "user", content: AI_PROMPT(stats) }], snap);
      if (!reply.startsWith(COACH_BUSY_PREFIX)) { text = reply; provider = coach.name; }
    } catch (e) {
      console.error("[review] AI review failed, using the rule-based one:", (e as Error).message);
    }
  }
  return WeeklyReview.findOneAndUpdate({ user: user._id, weekStart }, { stats, text, provider }, { upsert: true, returnDocument: "after" }).lean();
}
