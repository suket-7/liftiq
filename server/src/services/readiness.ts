import { EXERCISE_BY_ID, MUSCLES, type Muscle } from "../data/exercises";
import type { Nutrients } from "../models";
import { addDays } from "./dates";
import { isHardSet, type WorkoutLike } from "./training";

export interface RecoveryInput {
  sleepHours?: number | null;
  sleepQuality?: number | null;
  soreness?: number | null;
  energy?: number | null;
  stress?: number | null;
  motivation?: number | null;
  restingHr?: number | null;
  /** Night-time phone use inside the sleep window (Android, with usage access). */
  phoneScreenMinutes?: number | null;
  phonePickups?: number | null;
  phoneLongestDarkMinutes?: number | null;
}

export interface Component { score: number; weight: number; detail: string; missing: boolean }
export interface MuscleStatus { muscle: Muscle; status: "ready" | "recovering" | "fatigued"; fatigue: number; lastTrained: string | null }
export interface Readiness {
  score: number;
  band: "high" | "normal" | "low";
  headline: string;
  advice: string;
  components: { sleep: Component; wellness: Component; load: Component; nutrition: Component };
  muscles: MuscleStatus[];
}

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
const scale = (v: number, best: number, worst: number) => clamp(((v - worst) / (best - worst)) * 100);

/** Minutes it takes, on average, to fall back asleep after picking up the phone. */
const REFALL_ASLEEP_MIN = 10;

/**
 * Sleep lost to the phone during the night (Android, with usage access): the minutes the screen was on, plus
 * time to fall back asleep after each pickup. Capped so a bad reading can't wipe out a whole night.
 */
export function phoneSleepLossHours(r: RecoveryInput): number {
  if (r.phoneScreenMinutes == null || !r.sleepHours) return 0;
  const lost = (r.phoneScreenMinutes + REFALL_ASLEEP_MIN * (r.phonePickups ?? 0)) / 60;
  return Math.min(lost, r.sleepHours * 0.8);
}

function sleepComponent(r: RecoveryInput | null, goal: number): Component {
  if (!r?.sleepHours) return { score: 70, weight: 0.35, detail: "No sleep logged - assuming average.", missing: true };
  const lost = phoneSleepLossHours(r);
  const slept = r.sleepHours - lost;
  const hoursScore = clamp((slept / goal) * 100);
  let qualityScore = r.sleepQuality ? scale(r.sleepQuality, 5, 1) : hoursScore;
  // Broken sleep is worse than the hours suggest: the longest phone-free stretch should be 4-6 hours or more.
  if (r.phoneLongestDarkMinutes != null) qualityScore = Math.min(qualityScore, scale(r.phoneLongestDarkMinutes, 360, 90));
  const score = Math.round(hoursScore * 0.7 + qualityScore * 0.3);
  const phone = lost >= 0.1
    ? ` ${r.sleepHours.toFixed(1)} h in bed, minus ${lost.toFixed(1)} h on your phone (${r.phoneScreenMinutes} min screen time, ${r.phonePickups ?? 0} pickups).`
    : "";
  return { score, weight: 0.35, detail: `${slept.toFixed(1)} h of ${goal} h goal${r.sleepQuality ? `, quality ${r.sleepQuality}/5` : ""}.${phone}`, missing: false };
}

/**
 * How you feel: the check-in ratings, plus resting heart rate when a watch provides it. A resting pulse
 * well above your usual (8+ bpm) is a common sign of incomplete recovery, illness or stress.
 */
function wellnessComponent(r: RecoveryInput | null, hrBaseline: number | null): Component {
  const hrDelta = r?.restingHr && hrBaseline ? r.restingHr - hrBaseline : null;
  const parts = [
    r?.soreness != null ? scale(r.soreness, 1, 5) : null,
    r?.energy != null ? scale(r.energy, 5, 1) : null,
    r?.stress != null ? scale(r.stress, 1, 5) : null,
    r?.motivation != null ? scale(r.motivation, 5, 1) : null,
    hrDelta != null ? scale(hrDelta, -2, 8) : null,
  ].filter((x): x is number => x !== null);
  const hrText = r?.restingHr ? ` Resting heart rate ${Math.round(r.restingHr)} bpm${hrBaseline ? ` (usual ${Math.round(hrBaseline)})` : ""}.` : "";
  if (parts.length === 0) return { score: 70, weight: 0.35, detail: `No morning check-in yet.${hrText}`, missing: true };
  const score = Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
  const checkin = r?.soreness != null || r?.energy != null || r?.stress != null
    ? `Soreness ${r?.soreness ?? "-"}/5, energy ${r?.energy ?? "-"}/5, stress ${r?.stress ?? "-"}/5.` : "No check-in today.";
  return { score, weight: 0.35, detail: checkin + hrText, missing: false };
}

/**
 * Acute:chronic workload ratio on hard sets. Last 7 days vs the weekly
 * average of the last 28. A big jump in volume (> 1.3x) raises fatigue risk.
 */
function loadComponent(workouts: WorkoutLike[], date: string): Component {
  const hardSets = (from: string) =>
    workouts.filter((w) => w.date > from && w.date <= date)
      .reduce((n, w) => n + w.exercises.reduce((m, e) => m + e.sets.filter(isHardSet).length, 0), 0);
  const acute = hardSets(addDays(date, -7));
  const chronic = hardSets(addDays(date, -28)) / 4;
  if (chronic < 5) return { score: 85, weight: 0.2, detail: `${acute} hard sets this week. Not enough history for a trend yet.`, missing: true };
  const ratio = acute / chronic;
  let score: number;
  if (ratio <= 1.3) score = ratio < 0.8 ? 95 : 100;
  else if (ratio >= 1.6) score = 40;
  else score = Math.round(100 - ((ratio - 1.3) / 0.3) * 60);
  return { score, weight: 0.2, detail: `${acute} hard sets this week vs ${Math.round(chronic)}/week average (${ratio.toFixed(2)}x).`, missing: false };
}

function nutritionComponent(yesterday: Nutrients | null, kcalTarget: number, proteinTarget: number): Component {
  if (!yesterday || yesterday.kcal < 300) return { score: 70, weight: 0.1, detail: "Yesterday's food not logged.", missing: true };
  const proteinScore = clamp((yesterday.protein / proteinTarget) * 100);
  const kcalRatio = yesterday.kcal / kcalTarget;
  const kcalScore = kcalRatio >= 0.85 ? 100 : clamp(kcalRatio * 100);
  const score = Math.round(proteinScore * 0.6 + kcalScore * 0.4);
  return { score, weight: 0.1, detail: `Yesterday: ${Math.round(yesterday.protein)} g protein of ${proteinTarget} g, ${Math.round(yesterday.kcal)} kcal of ${kcalTarget}.`, missing: false };
}

/**
 * Per-muscle fatigue: each hard set adds 1 (primary) or 0.5 (secondary),
 * decaying with a ~30 h time constant. Below 3 = ready, above 8 = fatigued.
 */
function muscleStatus(workouts: WorkoutLike[], now: Date): MuscleStatus[] {
  const fatigue = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>;
  const last = Object.fromEntries(MUSCLES.map((m) => [m, null])) as Record<Muscle, string | null>;
  for (const w of workouts) {
    const at = w.finishedAt ?? w.startedAt ?? new Date(`${w.date}T18:00:00Z`);
    const hours = Math.max(0, (now.getTime() - new Date(at).getTime()) / 3_600_000);
    const decay = Math.exp(-hours / 30);
    for (const e of w.exercises) {
      const ex = EXERCISE_BY_ID.get(e.exerciseId);
      const hard = e.sets.filter(isHardSet).length;
      if (!ex || hard === 0) continue;
      for (const m of ex.primary) { fatigue[m] += hard * decay; if (!last[m] || w.date > last[m]!) last[m] = w.date; }
      for (const m of ex.secondary) fatigue[m] += hard * 0.5 * decay;
    }
  }
  return MUSCLES.map((m) => {
    const f = Math.round(fatigue[m] * 10) / 10;
    return { muscle: m, fatigue: f, lastTrained: last[m], status: f > 8 ? "fatigued" : f >= 3 ? "recovering" : "ready" };
  });
}

export function computeReadiness(args: {
  date: string;
  recovery: RecoveryInput | null;
  workouts: WorkoutLike[]; // last ~28 days
  yesterday: Nutrients | null;
  kcalTarget: number;
  proteinTarget: number;
  sleepGoal: number;
  /** Average resting heart rate over the previous 2 weeks, if known. */
  hrBaseline?: number | null;
  now?: Date;
}): Readiness {
  const components = {
    sleep: sleepComponent(args.recovery, args.sleepGoal),
    wellness: wellnessComponent(args.recovery, args.hrBaseline ?? null),
    load: loadComponent(args.workouts, args.date),
    nutrition: nutritionComponent(args.yesterday, args.kcalTarget, args.proteinTarget),
  };
  const score = Math.round(Object.values(components).reduce((sum, c) => sum + c.score * c.weight, 0));
  const band = score >= 80 ? "high" : score >= 50 ? "normal" : "low";
  const copy = {
    high: ["Ready to push", "Good day to go for a PR or add weight."],
    normal: ["Train as planned", "Follow your plan and normal progression."],
    low: ["Recovery day", "Cut volume ~30% (one fewer set per exercise) and skip PR attempts, or take a rest day."],
  }[band];
  return { score, band, headline: copy[0], advice: copy[1], components, muscles: muscleStatus(args.workouts, args.now ?? new Date()) };
}
