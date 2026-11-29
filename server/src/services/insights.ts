import type { Snapshot } from "./snapshot";

export interface Insight { id: string; priority: number; title: string; text: string }

const PROTEIN_IDEAS: Record<string, string> = {
  veg: "paneer, soya chunks, Greek yogurt/hung curd, dal + curd, tofu, or a scoop of whey",
  jain: "paneer, tofu, moong dal, soya chunks, curd, or a scoop of whey",
  eggetarian: "eggs/egg whites, paneer, soya chunks, Greek yogurt, or whey",
  nonveg: "chicken breast, eggs, fish, paneer, or whey",
};

const MICRO_TIPS: Record<string, string> = {
  b12: "B12 is mostly in animal foods - dairy helps, but vegetarians often need a supplement. Get it tested.",
  vitD: "Very little food has vitamin D. Get 15-20 min of midday sun, or ask a doctor about testing and a supplement.",
  iron: "Add spinach, soya, chana, or poha with lemon (vitamin C boosts iron absorption). Avoid tea right after meals.",
  calcium: "Add curd, milk, paneer, or tofu.",
  potassium: "Add bananas, potatoes, dal, coconut water, or more vegetables.",
  magnesium: "Add nuts, seeds, oats, or whole grains.",
  zinc: "Add pumpkin seeds, chana, nuts, or dairy.",
};

/** Rule-based observations from the user's data, highest priority first. */
export function buildInsights(s: Snapshot): Insight[] {
  const out: Insight[] = [];
  const t = s.targets;
  const diet = s.profile?.diet ?? "veg";

  // Readiness
  if (s.readiness.band === "low") out.push({ id: "readiness_low", priority: 100, title: `Readiness ${s.readiness.score} - go lighter today`, text: s.readiness.advice });
  else if (s.readiness.band === "high") out.push({ id: "readiness_high", priority: 40, title: `Readiness ${s.readiness.score} - green light`, text: s.readiness.advice });

  const fatigued = s.readiness.muscles.filter((m) => m.status === "fatigued").map((m) => m.muscle);
  if (fatigued.length) out.push({ id: "muscles_fatigued", priority: 60, title: "Still recovering", text: `${fatigued.join(", ")} took a lot of work recently. Avoid hard sets for them today if you can.` });

  // Nutrition (needs at least 3 logged days)
  const a = s.nutrition7.average;
  if (a && s.nutrition7.loggedDays >= 3) {
    if (a.protein < t.protein * 0.85) {
      out.push({ id: "protein_low", priority: 90, title: `Protein: ${Math.round(a.protein)} g/day vs ${t.protein} g target`, text: `You're about ${Math.round(t.protein - a.protein)} g short each day. Easy adds: ${PROTEIN_IDEAS[diet] ?? PROTEIN_IDEAS.veg}.` });
    }
    for (const [key, m] of Object.entries(t.micros)) {
      const val = a[key as keyof typeof a] ?? 0;
      if (m.kind === "min" && val < m.amount * 0.7) {
        out.push({ id: `micro_${key}`, priority: key === "b12" || key === "vitD" || key === "iron" ? 70 : 50, title: `${m.label} low: ${val} ${m.unit} vs ${m.amount} ${m.unit}`, text: MICRO_TIPS[key] ?? "" });
      }
      if (m.kind === "max" && val > m.amount * 1.15) {
        out.push({ id: `micro_${key}`, priority: 45, title: `${m.label} high: ${Math.round(val)} ${m.unit} vs ${m.amount} limit`, text: "Mostly from packaged food, pickles, papad, namkeen, and restaurant meals." });
      }
    }
  } else {
    out.push({ id: "log_food", priority: 30, title: "Log food for 3+ days", text: "Nutrition insights and your measured calorie burn unlock once you log a few full days." });
  }

  // Weight rate vs goal
  const rate = s.weight.weeklyRate;
  const kg = s.weight.latest?.trend;
  if (rate !== null && kg) {
    const pct = (rate / kg) * 100;
    const goal = s.profile?.goal;
    if (goal === "cut" && pct > -0.2) out.push({ id: "cut_slow", priority: 80, title: `Weight flat (${rate > 0 ? "+" : ""}${rate} kg/week)`, text: "For fat loss aim for -0.5% to -1% bodyweight per week. Cut ~150-200 kcal/day or add 2,000 steps." });
    if (goal === "cut" && pct < -1.2) out.push({ id: "cut_fast", priority: 80, title: `Losing fast (${rate} kg/week)`, text: "Faster than ~1%/week risks losing muscle. Add ~150-200 kcal/day, mostly carbs around training." });
    if (goal === "bulk" && pct > 0.6) out.push({ id: "bulk_fast", priority: 75, title: `Gaining fast (+${rate} kg/week)`, text: "Above ~0.5%/week is mostly fat for most lifters. Trim ~150 kcal/day." });
    if (goal === "bulk" && pct < 0.1) out.push({ id: "bulk_slow", priority: 75, title: `Not gaining (${rate} kg/week)`, text: "Add ~150-200 kcal/day - an extra roti with ghee, a banana shake, or a handful of peanuts." });
  }
  if (s.adaptiveTdee) out.push({ id: "tdee", priority: 20, title: `Measured maintenance: ~${s.adaptiveTdee.tdee} kcal`, text: `Calculated from ${s.adaptiveTdee.loggedDays} logged days and your weight trend. Your targets now use this.` });

  // Training
  for (const l of s.training.stalled.slice(0, 2)) {
    out.push({ id: `stall_${l.exerciseId}`, priority: 65, title: `${l.name} has stalled`, text: `No e1RM progress in 3 sessions (best ~${l.best} kg). Check sleep and calories first, then try a different rep range or a deload week.` });
  }
  if (s.training.workoutsLast14 >= 3) {
    const low = (["chest", "back", "quads", "shoulders"] as const).filter((m) => s.training.setsLast7ByMuscle[m] < 6);
    if (low.length) out.push({ id: "volume_low", priority: 35, title: "Low weekly volume", text: `${low.join(", ")} got under 6 hard sets this week. Most people grow best with ~10-20 sets per muscle per week.` });
  }

  // Steps & sleep
  if (s.steps.avg7 !== null && s.steps.avg7 < t.steps * 0.75) out.push({ id: "steps_low", priority: 40, title: `Steps averaging ${Math.round(s.steps.avg7)}`, text: `Goal is ${t.steps}. A 15-minute walk after lunch and dinner adds ~3,000.` });
  if (s.sleep.avg7 !== null && s.sleep.avg7 < 7) out.push({ id: "sleep_low", priority: 85, title: `Sleep averaging ${s.sleep.avg7.toFixed(1)} h`, text: "Under 7 h slows strength gains and recovery and increases hunger. Fixed wake time, no screens 30 min before bed." });

  return out.sort((x, y) => y.priority - x.priority);
}
