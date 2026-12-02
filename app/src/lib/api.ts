import Constants from "expo-constants";

/**
 * API base URL. In development the app reaches the server on the same PC that
 * runs Expo: we take the dev server's host (e.g. 192.168.1.5:8081) and use
 * port 4000. Set EXPO_PUBLIC_API_URL to override (e.g. a deployed server).
 */
function resolveBaseUrl(): string {
  const env = process.env.EXPO_PUBLIC_API_URL;
  if (env) return env.replace(/\/$/, "");
  const host = Constants.expoConfig?.hostUri?.split(":")[0];
  return `http://${host ?? "localhost"}:4000/api`;
}
export const API_URL = resolveBaseUrl();

let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;
export const setAuthToken = (t: string | null) => { authToken = t; };
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: Record<string, unknown>) { super(message); }
}

export async function api<T = any>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, __DEV__
      ? `Can't reach the server at ${API_URL}. Is it running, and is your phone on the same Wi-Fi?`
      : "Can't reach LiftIQ. Check your internet connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && authToken) onUnauthorized?.();
    throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`, data);
  }
  return data as T;
}

// ---------- Shared types (mirror the server responses) ----------
export type Nutrients = Record<
  "kcal" | "protein" | "carbs" | "fat" | "fiber" | "iron" | "calcium" | "b12" | "vitD" | "sodium" | "potassium" | "magnesium" | "zinc",
  number
>;

export interface Profile {
  sex?: "male" | "female";
  birthYear?: number;
  heightCm?: number;
  weightKg?: number;
  goal?: "cut" | "maintain" | "bulk";
  activityLevel?: "sedentary" | "light" | "moderate" | "very";
  experience?: "beginner" | "intermediate" | "advanced";
  diet?: "veg" | "eggetarian" | "nonveg" | "jain";
  trainingDaysPerWeek?: number;
  programId?: string;
  stepGoal?: number;
  sleepGoalHours?: number;
}

export interface User { id: string; name: string; email: string; onboarded: boolean; profile?: Profile; disclaimerAccepted?: boolean; aiConsent?: boolean; photoConsent?: boolean }

export interface PhotoEstimate { kcal: number; protein: number; carbs: number; fat: number; fiber: number }
export interface PhotoItem { name: string; grams: number; confidence: "high" | "medium" | "low"; food: Food | null; estimate: PhotoEstimate }
export interface PhotoStatus { enabled: boolean; provider: string; sharesForTraining: boolean; consent: boolean; remaining: number; dailyLimit: number }

export interface MicroTarget { amount: number; unit: string; kind: "min" | "max"; label: string }
export interface Targets {
  bmr: number; formulaTdee: number; tdee: number; tdeeSource: "formula" | "adaptive";
  kcal: number; protein: number; carbs: number; fat: number; fiber: number;
  micros: Record<string, MicroTarget>; steps: number; sleepHours: number;
}

export interface ReadinessComponent { score: number; weight: number; detail: string; missing: boolean }
export interface MuscleStatus { muscle: string; status: "ready" | "recovering" | "fatigued"; fatigue: number; lastTrained: string | null }
export interface Readiness {
  score: number; band: "high" | "normal" | "low"; headline: string; advice: string;
  components: Record<"sleep" | "wellness" | "load" | "nutrition", ReadinessComponent>;
  muscles: MuscleStatus[];
}

export interface Suggestion { weight: number | null; reps: number; action: string; note: string }
export interface PlannedExercise { exerciseId: string; name: string; sets: number; repMin: number; repMax: number; suggestion: Suggestion }
export interface Plan { program: { id: string; name: string }; dayName: string; exercises: PlannedExercise[] }

export interface WorkoutSet { weight: number; reps: number; rir?: number | null; warmup?: boolean; done?: boolean }
export interface WorkoutExercise { exerciseId: string; repMin?: number; repMax?: number; sets: WorkoutSet[] }
export interface Workout { _id: string; date: string; dayName?: string; programId?: string; startedAt: string; finishedAt?: string | null; exercises: WorkoutExercise[]; notes?: string }

export interface Exercise { id: string; name: string; primary: string[]; secondary: string[]; equipment: string; increment: number; compound: boolean }

export interface Food {
  _id: string; name: string; brand?: string; category?: string; diet?: string;
  per100g: Nutrients; servings: { label: string; grams: number }[]; source: string; barcode?: string; communityAdded?: boolean;
}
export interface FoodEntry { _id: string; date: string; meal: Meal; foodName: string; grams: number; servingLabel?: string; quantity?: number; nutrients: Nutrients }
export type Meal = "breakfast" | "lunch" | "snacks" | "dinner";

export interface Insight { id: string; priority: number; title: string; text: string }
export interface WeightPoint { date: string; kg: number; trend: number }
