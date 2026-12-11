import Constants from "expo-constants";
import { setOnline } from "./network";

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

/**
 * Resolves once the saved login has been read from the phone at startup. Every request waits for it,
 * so no screen can call the server before the app knows who is logged in.
 */
let resolveAuthLoaded: () => void = () => {};
const authLoaded = new Promise<void>((resolve) => { resolveAuthLoaded = resolve; });
export const markAuthLoaded = () => resolveAuthLoaded();
let onUnauthorized: (() => void) | null = null;
export const setAuthToken = (t: string | null) => { authToken = t; };
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: Record<string, unknown>) { super(message); }
}

/** How long to wait before giving up, so a weak connection shows "try again" instead of spinning forever. */
const DEFAULT_TIMEOUT_MS = 30_000;

export async function api<T = any>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown,
  opts: { timeoutMs?: number } = {},
): Promise<T> {
  await authLoaded;
  let res: Response;
  const sentToken = authToken; // the login this request was made with
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(sentToken ? { Authorization: `Bearer ${sentToken}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    setOnline(false);
    throw new ApiError(0, timedOut
      ? "LiftIQ is taking too long to respond. Check your connection and try again."
      : __DEV__
        ? `Can't reach the server at ${API_URL}. Is it running, and is your phone on the same Wi-Fi?`
        : "Can't reach LiftIQ. Check your internet connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  setOnline(true);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Only a request made with the current login can end the session. (A request sent before the
    // saved login finished loading also gets 401, and must not log the user out.)
    if (res.status === 401 && sentToken && sentToken === authToken) onUnauthorized?.();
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

export interface User {
  id: string; name: string; email: string; onboarded: boolean; profile?: Profile;
  disclaimerAccepted?: boolean; aiConsent?: boolean; photoConsent?: boolean; favoriteExercises?: string[];
  /** A fast being kept, through `until` (inclusive). */
  fasting?: { kind: FastKind; until: string } | null;
  /** False until the first-run tour is finished or skipped. (Missing on older servers: then no tour.) */
  tourSeen?: boolean;
  /** Can review and correct foods (server's ADMIN_EMAILS). */
  isAdmin?: boolean;
}

export interface PhotoEstimate { kcal: number; protein: number; carbs: number; fat: number; fiber: number }
export interface PhotoItem { name: string; grams: number; confidence: "high" | "medium" | "low"; food: Food | null; estimate: PhotoEstimate }
export interface PhotoStatus { enabled: boolean; provider: string; sharesForTraining: boolean; consent: boolean; remaining: number; dailyLimit: number }

export interface MicroTarget { amount: number; unit: string; kind: "min" | "max"; label: string }
export interface Targets {
  bmr: number; formulaTdee: number; tdee: number; tdeeSource: "formula" | "adaptive";
  kcal: number; protein: number; carbs: number; fat: number; fiber: number;
  micros: Record<string, MicroTarget>; steps: number; sleepHours: number;
  /** "training" once a workout is logged today, else "rest"; carbs move up or down by kcalShift. */
  dayType?: "training" | "rest" | null; kcalShift?: number;
}

/** Today's plan: what to do and why, from the user's own data. */
export interface PlanStep { id: "train" | "rest" | "eat" | "sleep" | "move" | "checkin"; icon: string; title: string; why: string }
export interface TodayPlan { headline: string; steps: PlanStep[] }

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
export interface WorkoutExercise { exerciseId: string; /** superset letter */ group?: string | null; repMin?: number; repMax?: number; sets: WorkoutSet[] }
export interface Workout { _id: string; date: string; dayName?: string; programId?: string; startedAt: string; finishedAt?: string | null; exercises: WorkoutExercise[]; notes?: string }

export type Equipment = "barbell" | "dumbbell" | "machine" | "cable" | "bodyweight";
export interface Exercise { id: string; name: string; primary: string[]; secondary: string[]; equipment: Equipment; increment: number; compound: boolean; pattern?: string }

/** A workout the user built and saved ("My workouts"). */
export interface RoutineExercise { exerciseId: string; group?: string | null; sets: number; repMin: number; repMax: number }
export interface Routine { _id: string; name: string; exercises: RoutineExercise[]; lastUsedAt?: string; updatedAt?: string }

export interface Food {
  _id: string; name: string; brand?: string; category?: string; diet?: string;
  per100g: Nutrients; servings: { label: string; grams: number }[]; source: string; barcode?: string; communityAdded?: boolean; /** checked by a reviewer */ verified?: boolean;
}
export interface FoodEntry { _id: string; date: string; meal: Meal; foodName: string; grams: number; servingLabel?: string; quantity?: number; nutrients: Nutrients }
export type Meal = "breakfast" | "lunch" | "snacks" | "dinner";

export interface Insight { id: string; priority: number; title: string; text: string }
export interface WeightPoint { date: string; kg: number; trend: number }

export type FastKind = "navratri" | "ekadashi" | "ramzan" | "jain" | "other";
