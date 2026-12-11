import type { PlannedExercise } from "./snapshot";
import type { Snapshot } from "./snapshot";

/**
 * "What to do today, and why": a short, ordered list built from rules, not AI, so it's instant, free and
 * every reason can be traced to the user's own numbers. Shown at the top of the Today screen.
 */
export interface PlanStep {
  id: "train" | "rest" | "eat" | "sleep" | "move" | "checkin";
  icon: string;
  title: string;
  why: string;
}

export interface TodayPlan {
  headline: string;
  steps: PlanStep[];
}

interface NextWorkout { dayName: string; exercises: PlannedExercise[] }

const PROTEIN_IDEA: Record<string, string> = {
  veg: "a katori of paneer bhurji or soya chunks (~25 g protein)",
  jain: "paneer tikka or a glass of milk with whey (~25 g protein)",
  eggetarian: "a 3-egg omelette with a katori of curd (~25 g protein)",
  nonveg: "150 g chicken breast (~35 g protein)",
};

/** Protein that fits each kind of fast. */
const FAST_PROTEIN: Record<string, string> = {
  navratri: "paneer, curd, milk, makhana or roasted peanuts (rajgira and kuttu rotis beat sabudana for protein)",
  ekadashi: "paneer, curd, milk, makhana or peanuts",
  ramzan: "eggs, curd or paneer at sehri, and chicken, dal or chana at iftar, split across both meals",
  jain: "paneer, curd, milk, moong or chana (whatever your fast allows)",
  other: "the protein-rich foods your fast allows: milk, curd, paneer, nuts",
};

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** "07:00" minus hours, as "22:30". */
function bedtimeFor(wake: string, hours: number) {
  const [h, m] = wake.split(":").map(Number);
  const mins = (((h * 60 + m - hours * 60) % 1440) + 1440) % 1440;
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(Math.round(mins % 60)).padStart(2, "0")}`;
}

export function buildTodayPlan(s: Snapshot, next: NextWorkout, daysPerWeek: number): TodayPlan {
  const steps: PlanStep[] = [];
  const r = s.readiness;
  const t = s.targets;
  const slept = s.sleep.lastNight;

  // ---------- Training ----------
  const gap = s.training.lastWorkoutDate ? daysBetween(s.training.lastWorkoutDate, s.date) : null;
  const usualGap = 7 / Math.max(1, daysPerWeek);
  const restDue = gap === 1 && usualGap >= 2; // trained yesterday and usually rests between sessions
  const lead = next.exercises[0];
  const progress = next.exercises.find((e) => e.suggestion.action === "increase" && e.suggestion.weight);

  if (s.fasting === "ramzan" && !s.training.trainedToday) {
    steps.push({ id: "train", icon: "moon", title: `Train ${next.dayName} after iftar, or just before it`, why: "Lifting while fasting and dehydrated is harder and riskier. Keep the weights, drop one set, and drink water between sets once you've eaten." });
  } else if (s.training.trainedToday) {
    steps.push({ id: "rest", icon: "checkmark-circle", title: "Workout done: now recover", why: "Hit your protein, drink water and sleep well tonight. That's when the muscle is built." });
  } else if (r.band === "low") {
    steps.push({
      id: "train", icon: "battery-half",
      title: `Lighter ${next.dayName}: ${lead ? `${lead.sets} sets each, same weights` : "fewer sets, same weights"}, or rest`,
      why: `Readiness is ${r.score}/100. ${r.components.sleep.detail} One easier day now beats a stalled week.`,
    });
  } else if (restDue) {
    steps.push({ id: "rest", icon: "bed", title: "Rest day: a walk is plenty", why: `You trained yesterday, and on ${daysPerWeek} days a week your muscles grow on the days in between.` });
  } else {
    steps.push({
      id: "train", icon: "barbell",
      title: progress ? `Train ${next.dayName}: go up to ${progress.suggestion.weight} kg on ${progress.name}` : `Train ${next.dayName}`,
      why: progress
        ? `You hit the top of your rep range last time. ${r.band === "high" ? `Readiness is high (${r.score}), so push.` : "Leave 1-2 reps in the tank."}`
        : r.band === "high" ? `Readiness is high (${r.score}). A good day to beat last time's reps.` : `Readiness is ${r.score}. Train as planned and stop each set 1-2 reps short of failure.`,
    });
  }

  // ---------- Food ----------
  const proteinLeft = Math.round(t.protein - s.today.protein);
  const kcalLeft = Math.round(t.kcal - s.today.kcal);
  const dayNote = t.dayType === "training"
    ? `Training day: +${t.kcalShift} kcal of carbs to fuel it.`
    : t.dayType === "rest" && t.kcalShift < 0 ? `Rest day: ${Math.abs(t.kcalShift)} kcal fewer carbs; it goes up when you log a workout.` : "";
  if (proteinLeft > 15) {
    const idea = s.fasting ? FAST_PROTEIN[s.fasting] : PROTEIN_IDEA[s.profile?.diet ?? "veg"] ?? PROTEIN_IDEA.veg;
    steps.push({ id: "eat", icon: "restaurant", title: `Eat ${proteinLeft} g more protein`, why: `Try ${idea}. ${dayNote}`.trim() });
  } else if (kcalLeft > 300) {
    steps.push({ id: "eat", icon: "restaurant", title: `~${kcalLeft} kcal left today`, why: `Protein is on track. ${dayNote}`.trim() });
  } else if (kcalLeft < -200 && s.profile?.goal === "cut") {
    steps.push({ id: "eat", icon: "restaurant", title: "You're over today's calories", why: "No problem: one day doesn't undo a week. Keep dinner light and protein-heavy." });
  }

  // ---------- Sleep ----------
  if (slept == null) {
    steps.push({ id: "checkin", icon: "moon", title: "Log last night's sleep (10 sec)", why: "Readiness is guessing without it, and so is your plan." });
  } else if (slept < t.sleepHours - 1) {
    const wake = s.sleep.wakeTime;
    steps.push({
      id: "sleep", icon: "moon",
      title: wake ? `In bed by ${bedtimeFor(wake, t.sleepHours + 0.25)} tonight` : `Aim for ${t.sleepHours} h tonight`,
      why: s.sleep.phoneMinutes && s.sleep.phoneMinutes >= 15
        ? `You slept about ${slept.toFixed(1)} h, after ${s.sleep.phoneMinutes} min on your phone in the night. Try leaving it out of reach tonight.`
        : `You slept ${slept.toFixed(1)} h. Short sleep slows recovery and makes the next workout feel heavier.`,
    });
  }

  // ---------- Steps ----------
  const stepsLeft = t.steps - (s.steps.today ?? 0);
  if (stepsLeft > 1500) {
    steps.push({
      id: "move", icon: "walk", title: `${Math.round(stepsLeft / 100) * 100} more steps`,
      why: s.profile?.goal === "cut" ? "Walking burns fat without eating into recovery: a 20-minute walk is ~2,500 steps." : "Easy movement helps recovery: a 20-minute walk is ~2,500 steps.",
    });
  }

  const headline = s.training.trainedToday ? "Recovery mode"
    : steps[0].id === "rest" ? "Rest and recharge"
    : r.band === "low" ? "Go easy today"
    : r.band === "high" ? "Green light: push today"
    : "A solid training day";
  return { headline, steps: steps.slice(0, 4) };
}
