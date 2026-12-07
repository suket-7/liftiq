import { EXERCISE_BY_ID } from "../data/exercises";

/**
 * Builds a weekly plan from a few answers, the way a coach would: pick a split for the number of days,
 * then fill each day with movement "slots" (squat, hinge, push, pull…) using exercises the equipment allows.
 * Days of the same type (Upper A / Upper B) get different exercises for variety.
 */

export type Equipment = "gym" | "dumbbells" | "bodyweight";
export type Focus = "balanced" | "upper" | "glutes" | "strength";
export type Level = "beginner" | "intermediate" | "advanced";

type Slot =
  | "squat" | "hinge" | "single_leg" | "glute" | "quad_iso" | "ham_iso" | "calves"
  | "h_push" | "incline_push" | "v_push" | "v_pull" | "h_pull" | "shoulder_iso" | "rear_delt" | "chest_iso"
  | "triceps" | "biceps" | "core";

/** Candidate exercises per slot, best first, for each kind of equipment. */
const POOLS: Record<Slot, Record<Equipment, string[]>> = {
  squat: { gym: ["squat", "hack_squat", "leg_press", "front_squat", "goblet_squat"], dumbbells: ["goblet_squat", "bulgarian_split_squat"], bodyweight: ["bodyweight_squat"] },
  hinge: { gym: ["rdl", "deadlift", "trap_bar_deadlift", "good_morning"], dumbbells: ["db_rdl"], bodyweight: ["glute_bridge"] },
  single_leg: { gym: ["bulgarian_split_squat", "walking_lunge", "reverse_lunge", "step_up"], dumbbells: ["reverse_lunge", "bulgarian_split_squat", "step_up", "walking_lunge"], bodyweight: ["bodyweight_lunge"] },
  glute: { gym: ["hip_thrust", "cable_kickback", "glute_bridge"], dumbbells: ["glute_bridge"], bodyweight: ["glute_bridge"] },
  quad_iso: { gym: ["leg_extension"], dumbbells: [], bodyweight: [] },
  ham_iso: { gym: ["leg_curl", "lying_leg_curl"], dumbbells: ["db_rdl"], bodyweight: [] },
  calves: { gym: ["standing_calf_raise", "seated_calf_raise"], dumbbells: ["db_calf_raise"], bodyweight: [] },
  h_push: { gym: ["bench_press", "db_bench_press", "machine_chest_press"], dumbbells: ["db_bench_press", "push_up"], bodyweight: ["push_up", "decline_push_up"] },
  incline_push: { gym: ["incline_db_press", "incline_bench_press", "incline_machine_press"], dumbbells: ["incline_db_press"], bodyweight: ["decline_push_up"] },
  v_push: { gym: ["ohp", "db_shoulder_press", "machine_shoulder_press", "arnold_press"], dumbbells: ["db_shoulder_press", "arnold_press"], bodyweight: ["pike_push_up"] },
  v_pull: { gym: ["pull_up", "lat_pulldown", "chin_up", "close_grip_pulldown"], dumbbells: ["pull_up"], bodyweight: ["pull_up", "chin_up"] },
  h_pull: { gym: ["barbell_row", "seated_cable_row", "chest_supported_row", "db_row", "machine_row"], dumbbells: ["db_row"], bodyweight: [] },
  shoulder_iso: { gym: ["lateral_raise", "cable_lateral_raise"], dumbbells: ["lateral_raise", "seated_db_lateral_raise"], bodyweight: [] },
  rear_delt: { gym: ["face_pull", "reverse_pec_deck", "rear_delt_fly"], dumbbells: ["rear_delt_fly"], bodyweight: [] },
  chest_iso: { gym: ["cable_fly", "pec_deck", "db_fly"], dumbbells: ["db_fly"], bodyweight: [] },
  triceps: { gym: ["tricep_pushdown", "overhead_tricep_ext", "rope_pushdown", "skull_crusher"], dumbbells: ["db_overhead_ext", "db_kickback"], bodyweight: ["bench_dip", "diamond_push_up"] },
  biceps: { gym: ["db_curl", "hammer_curl", "barbell_curl", "cable_curl", "incline_db_curl"], dumbbells: ["db_curl", "hammer_curl", "concentration_curl"], bodyweight: ["chin_up"] },
  core: { gym: ["cable_crunch", "hanging_leg_raise", "plank", "ab_wheel"], dumbbells: ["plank", "crunch", "lying_leg_raise"], bodyweight: ["plank", "lying_leg_raise", "mountain_climber", "crunch"] },
};

type DayType = "full" | "upper" | "lower" | "push" | "pull" | "legs";
const DAY_SLOTS: Record<DayType, Slot[]> = {
  full: ["squat", "h_push", "h_pull", "hinge", "v_push", "v_pull", "core"],
  upper: ["h_push", "v_pull", "v_push", "h_pull", "shoulder_iso", "triceps", "biceps"],
  lower: ["squat", "hinge", "single_leg", "ham_iso", "calves", "core"],
  push: ["h_push", "v_push", "incline_push", "shoulder_iso", "triceps", "chest_iso"],
  pull: ["v_pull", "h_pull", "hinge", "rear_delt", "biceps", "biceps"],
  legs: ["squat", "hinge", "single_leg", "quad_iso", "ham_iso", "calves"],
};
const SPLITS: Record<number, { type: DayType; name: string }[]> = {
  2: [{ type: "full", name: "Full Body A" }, { type: "full", name: "Full Body B" }],
  3: [{ type: "full", name: "Full Body A" }, { type: "full", name: "Full Body B" }, { type: "full", name: "Full Body C" }],
  4: [{ type: "upper", name: "Upper A" }, { type: "lower", name: "Lower A" }, { type: "upper", name: "Upper B" }, { type: "lower", name: "Lower B" }],
  5: [{ type: "upper", name: "Upper" }, { type: "lower", name: "Lower" }, { type: "push", name: "Push" }, { type: "pull", name: "Pull" }, { type: "legs", name: "Legs" }],
  6: [{ type: "push", name: "Push A" }, { type: "pull", name: "Pull A" }, { type: "legs", name: "Legs A" }, { type: "push", name: "Push B" }, { type: "pull", name: "Pull B" }, { type: "legs", name: "Legs B" }],
};
/** Exercises whose rep range shouldn't follow the general rule: [sets, min, max]. */
const REP_OVERRIDE: Record<string, [number, number, number]> = {
  deadlift: [3, 3, 6], trap_bar_deadlift: [3, 4, 6], good_morning: [3, 6, 10],
  pull_up: [3, 5, 10], chin_up: [3, 5, 10], pike_push_up: [3, 6, 12], diamond_push_up: [3, 6, 15],
};
const ISOLATION: Slot[] = ["quad_iso", "ham_iso", "calves", "shoulder_iso", "rear_delt", "chest_iso", "triceps", "biceps", "glute"];

export interface GeneratedDay { name: string; exercises: { exerciseId: string; sets: number; repMin: number; repMax: number }[] }

export function generatePlan(opts: { days: number; equipment: Equipment; focus: Focus; level: Level }): { name: string; days: GeneratedDay[] } {
  const split = SPLITS[Math.min(6, Math.max(2, opts.days))];
  const seenOfType = new Map<DayType, number>();
  const days = split.map(({ type, name }) => {
    const variant = seenOfType.get(type) ?? 0;
    seenOfType.set(type, variant + 1);
    let slots = [...DAY_SLOTS[type]];
    // Focus tweaks
    if (opts.focus === "glutes" && (type === "lower" || type === "full" || type === "legs")) slots.splice(1, 0, "glute");
    if (opts.focus === "upper" && (type === "full" || type === "upper")) slots.push("shoulder_iso", "biceps");
    if (opts.focus === "strength") slots = slots.filter((s) => !["chest_iso", "rear_delt", "quad_iso"].includes(s));
    if (opts.level === "beginner") slots = slots.slice(0, type === "full" ? 6 : 5);

    const used = new Set<string>();
    const exercises = slots.flatMap((slot, i) => {
      const pool = POOLS[slot][opts.equipment].filter((id) => EXERCISE_BY_ID.has(id) && !used.has(id));
      if (!pool.length) return [];
      // Rotate choices between days of the same type, and between repeated slots in one day.
      const repeat = slots.slice(0, i).filter((s) => s === slot).length;
      const id = pool[(variant + repeat) % pool.length];
      used.add(id);
      const iso = ISOLATION.includes(slot) || !EXERCISE_BY_ID.get(id)!.compound;
      const timed = id === "plank" || id === "mountain_climber";
      if (timed) return [{ exerciseId: id, sets: 3, repMin: 30, repMax: 60 }];
      if ((id === "pull_up" || id === "chin_up") && opts.equipment === "bodyweight") return [{ exerciseId: id, sets: 3, repMin: 3, repMax: 8 }];
      const override = REP_OVERRIDE[id];
      if (override) return [{ exerciseId: id, sets: override[0], repMin: override[1], repMax: override[2] }];
      if (opts.equipment === "bodyweight") return [{ exerciseId: id, sets: 3, repMin: iso ? 12 : 8, repMax: 20 }];
      const barbell = EXERCISE_BY_ID.get(id)!.equipment === "barbell";
      if (opts.focus === "strength" && !iso && barbell && i < 2) return [{ exerciseId: id, sets: 4, repMin: 3, repMax: 6 }];
      if (iso) return [{ exerciseId: id, sets: opts.level === "beginner" ? 2 : 3, repMin: 10, repMax: slot === "shoulder_iso" || slot === "calves" ? 20 : 15 }];
      return [{ exerciseId: id, sets: opts.level === "beginner" ? 3 : i < 2 ? 4 : 3, repMin: opts.level === "beginner" ? 8 : i < 2 ? 5 : 8, repMax: opts.level === "beginner" ? 12 : i < 2 ? 8 : 12 }];
    });
    return { name, exercises };
  });
  const what = { gym: "gym", dumbbells: "dumbbell", bodyweight: "bodyweight" }[opts.equipment];
  return { name: `${opts.days}-day ${what} plan`, days };
}
