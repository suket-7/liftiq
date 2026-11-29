export const MUSCLES = [
  "chest", "back", "shoulders", "biceps", "triceps",
  "quads", "hamstrings", "glutes", "calves", "abs",
] as const;
export type Muscle = (typeof MUSCLES)[number];

export interface Exercise {
  id: string;
  name: string;
  primary: Muscle[];
  secondary: Muscle[];
  equipment: "barbell" | "dumbbell" | "machine" | "cable" | "bodyweight";
  /** Smallest sensible weight jump in kg (0 = progress reps instead). */
  increment: number;
  compound: boolean;
}

// [id, name, primary, secondary, equipment, increment, compound]
type Row = [string, string, Muscle[], Muscle[], Exercise["equipment"], number, boolean];
const rows: Row[] = [
  // Chest
  ["bench_press", "Barbell Bench Press", ["chest"], ["triceps", "shoulders"], "barbell", 2.5, true],
  ["incline_bench_press", "Incline Barbell Bench Press", ["chest"], ["shoulders", "triceps"], "barbell", 2.5, true],
  ["db_bench_press", "Dumbbell Bench Press", ["chest"], ["triceps", "shoulders"], "dumbbell", 2.5, true],
  ["incline_db_press", "Incline Dumbbell Press", ["chest"], ["shoulders", "triceps"], "dumbbell", 2.5, true],
  ["machine_chest_press", "Machine Chest Press", ["chest"], ["triceps"], "machine", 2.5, true],
  ["cable_fly", "Cable Fly", ["chest"], [], "cable", 2.5, false],
  ["pec_deck", "Pec Deck", ["chest"], [], "machine", 2.5, false],
  ["push_up", "Push-up", ["chest"], ["triceps", "shoulders"], "bodyweight", 0, true],
  ["dips", "Dips", ["chest", "triceps"], ["shoulders"], "bodyweight", 0, true],
  // Back
  ["deadlift", "Deadlift", ["back", "hamstrings", "glutes"], ["quads"], "barbell", 5, true],
  ["barbell_row", "Barbell Row", ["back"], ["biceps"], "barbell", 2.5, true],
  ["pull_up", "Pull-up", ["back"], ["biceps"], "bodyweight", 0, true],
  ["lat_pulldown", "Lat Pulldown", ["back"], ["biceps"], "cable", 2.5, true],
  ["seated_cable_row", "Seated Cable Row", ["back"], ["biceps"], "cable", 2.5, true],
  ["db_row", "One-arm Dumbbell Row", ["back"], ["biceps"], "dumbbell", 2.5, true],
  ["t_bar_row", "T-bar Row", ["back"], ["biceps"], "barbell", 2.5, true],
  ["chest_supported_row", "Chest-supported Row", ["back"], ["biceps"], "machine", 2.5, true],
  ["straight_arm_pulldown", "Straight-arm Pulldown", ["back"], [], "cable", 2.5, false],
  ["face_pull", "Face Pull", ["shoulders"], ["back"], "cable", 2.5, false],
  // Shoulders
  ["ohp", "Overhead Press", ["shoulders"], ["triceps"], "barbell", 2.5, true],
  ["db_shoulder_press", "Dumbbell Shoulder Press", ["shoulders"], ["triceps"], "dumbbell", 2.5, true],
  ["machine_shoulder_press", "Machine Shoulder Press", ["shoulders"], ["triceps"], "machine", 2.5, true],
  ["lateral_raise", "Dumbbell Lateral Raise", ["shoulders"], [], "dumbbell", 1, false],
  ["cable_lateral_raise", "Cable Lateral Raise", ["shoulders"], [], "cable", 1, false],
  ["rear_delt_fly", "Rear Delt Fly", ["shoulders"], ["back"], "dumbbell", 1, false],
  // Arms
  ["barbell_curl", "Barbell Curl", ["biceps"], [], "barbell", 2.5, false],
  ["db_curl", "Dumbbell Curl", ["biceps"], [], "dumbbell", 1, false],
  ["hammer_curl", "Hammer Curl", ["biceps"], [], "dumbbell", 1, false],
  ["incline_db_curl", "Incline Dumbbell Curl", ["biceps"], [], "dumbbell", 1, false],
  ["preacher_curl", "Preacher Curl", ["biceps"], [], "machine", 2.5, false],
  ["tricep_pushdown", "Triceps Pushdown", ["triceps"], [], "cable", 2.5, false],
  ["overhead_tricep_ext", "Overhead Triceps Extension", ["triceps"], [], "cable", 2.5, false],
  ["skull_crusher", "Skull Crusher", ["triceps"], [], "barbell", 2.5, false],
  ["close_grip_bench", "Close-grip Bench Press", ["triceps"], ["chest"], "barbell", 2.5, true],
  // Legs
  ["squat", "Back Squat", ["quads", "glutes"], ["hamstrings", "back"], "barbell", 5, true],
  ["front_squat", "Front Squat", ["quads"], ["glutes", "back"], "barbell", 2.5, true],
  ["hack_squat", "Hack Squat", ["quads"], ["glutes"], "machine", 5, true],
  ["leg_press", "Leg Press", ["quads", "glutes"], [], "machine", 5, true],
  ["goblet_squat", "Goblet Squat", ["quads"], ["glutes"], "dumbbell", 2.5, true],
  ["rdl", "Romanian Deadlift", ["hamstrings", "glutes"], ["back"], "barbell", 5, true],
  ["bulgarian_split_squat", "Bulgarian Split Squat", ["quads", "glutes"], [], "dumbbell", 2.5, true],
  ["walking_lunge", "Walking Lunge", ["quads", "glutes"], ["hamstrings"], "dumbbell", 2.5, true],
  ["hip_thrust", "Hip Thrust", ["glutes"], ["hamstrings"], "barbell", 5, true],
  ["leg_extension", "Leg Extension", ["quads"], [], "machine", 2.5, false],
  ["leg_curl", "Leg Curl", ["hamstrings"], [], "machine", 2.5, false],
  ["standing_calf_raise", "Standing Calf Raise", ["calves"], [], "machine", 5, false],
  ["seated_calf_raise", "Seated Calf Raise", ["calves"], [], "machine", 2.5, false],
  // Core
  ["hanging_leg_raise", "Hanging Leg Raise", ["abs"], [], "bodyweight", 0, false],
  ["cable_crunch", "Cable Crunch", ["abs"], [], "cable", 2.5, false],
  ["ab_wheel", "Ab Wheel Rollout", ["abs"], [], "bodyweight", 0, false],
  ["plank", "Plank (reps = seconds)", ["abs"], [], "bodyweight", 0, false],
];

export const EXERCISES: Exercise[] = rows.map(([id, name, primary, secondary, equipment, increment, compound]) => ({
  id, name, primary, secondary, equipment, increment, compound,
}));
export const EXERCISE_BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));
