import type { UserDoc } from "../models";

type Profile = NonNullable<UserDoc["profile"]>;

const ACTIVITY: Record<string, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, very: 1.725 };

/** How a micronutrient target should be read: reach at least, or stay under. */
export interface MicroTarget { amount: number; unit: string; kind: "min" | "max"; label: string }

export interface Targets {
  bmr: number;
  formulaTdee: number;
  tdee: number;
  tdeeSource: "formula" | "adaptive";
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  micros: Record<string, MicroTarget>;
  steps: number;
  sleepHours: number;
}

/**
 * Daily targets.
 * - BMR: Mifflin-St Jeor. TDEE = BMR x activity factor, unless an adaptive
 *   (measured) TDEE is available from intake + weight trend.
 * - Cut: -20% (~0.5-1% bodyweight/week). Bulk: +10% (slow lean gain).
 * - Protein: 2.0 g/kg on a cut, 1.8 g/kg otherwise (above the ~1.6 g/kg
 *   point where extra protein stops adding muscle, per Morton et al. 2018).
 * - Fat: 25% of calories, at least 0.6 g/kg. Carbs: the rest.
 * - Micros: ICMR-NIN 2020 RDAs for Indian adults; sodium is an upper limit (WHO).
 */
export function computeTargets(p: Profile, adaptiveTdee?: number | null): Targets {
  const weight = p.weightKg ?? 70;
  const height = p.heightCm ?? 170;
  const age = p.birthYear ? new Date().getFullYear() - p.birthYear : 25;
  const male = p.sex !== "female";

  const bmr = 10 * weight + 6.25 * height - 5 * age + (male ? 5 : -161);
  const formulaTdee = bmr * (ACTIVITY[p.activityLevel ?? "light"] ?? 1.375);
  const tdee = adaptiveTdee ?? formulaTdee;

  const goalFactor = p.goal === "cut" ? 0.8 : p.goal === "bulk" ? 1.1 : 1;
  const kcal = Math.max(male ? 1500 : 1200, tdee * goalFactor);

  const protein = weight * (p.goal === "cut" ? 2.0 : 1.8);
  const fat = Math.max((kcal * 0.25) / 9, weight * 0.6);
  const carbs = Math.max(0, (kcal - protein * 4 - fat * 9) / 4);

  return {
    bmr: Math.round(bmr),
    formulaTdee: Math.round(formulaTdee),
    tdee: Math.round(tdee),
    tdeeSource: adaptiveTdee ? "adaptive" : "formula",
    kcal: Math.round(kcal / 10) * 10,
    protein: Math.round(protein),
    carbs: Math.round(carbs),
    fat: Math.round(fat),
    fiber: Math.max(25, Math.round((kcal / 1000) * 15)),
    micros: {
      iron: { amount: male ? 19 : 29, unit: "mg", kind: "min", label: "Iron" },
      calcium: { amount: 1000, unit: "mg", kind: "min", label: "Calcium" },
      b12: { amount: 2.5, unit: "µg", kind: "min", label: "Vitamin B12" },
      vitD: { amount: 15, unit: "µg", kind: "min", label: "Vitamin D" },
      potassium: { amount: 3500, unit: "mg", kind: "min", label: "Potassium" },
      magnesium: { amount: male ? 440 : 370, unit: "mg", kind: "min", label: "Magnesium" },
      zinc: { amount: male ? 17 : 13.2, unit: "mg", kind: "min", label: "Zinc" },
      sodium: { amount: 2000, unit: "mg", kind: "max", label: "Sodium" },
    },
    steps: p.stepGoal ?? 8000,
    sleepHours: p.sleepGoalHours ?? 8,
  };
}
