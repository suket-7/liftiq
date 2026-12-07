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
  /** Movement pattern: picks the app's animation and coaching cues (app/src/lib/exerciseMotion.ts). */
  pattern: string;
}

// [id, name, primary, secondary, equipment, increment, compound, pattern]
type Row = [string, string, Muscle[], Muscle[], Exercise["equipment"], number, boolean, string];
const rows: Row[] = [
  // Chest
  ["bench_press", "Barbell Bench Press", ["chest"], ["triceps", "shoulders"], "barbell", 2.5, true, "bench"],
  ["incline_bench_press", "Incline Barbell Bench Press", ["chest"], ["shoulders", "triceps"], "barbell", 2.5, true, "bench_incline"],
  ["db_bench_press", "Dumbbell Bench Press", ["chest"], ["triceps", "shoulders"], "dumbbell", 2.5, true, "bench"],
  ["incline_db_press", "Incline Dumbbell Press", ["chest"], ["shoulders", "triceps"], "dumbbell", 2.5, true, "bench_incline"],
  ["machine_chest_press", "Machine Chest Press", ["chest"], ["triceps"], "machine", 2.5, true, "press_seated_h"],
  ["cable_fly", "Cable Fly", ["chest"], [], "cable", 2.5, false, "fly_standing"],
  ["pec_deck", "Pec Deck", ["chest"], [], "machine", 2.5, false, "fly_seated"],
  ["push_up", "Push-up", ["chest"], ["triceps", "shoulders"], "bodyweight", 0, true, "pushup"],
  ["dips", "Dips", ["chest", "triceps"], ["shoulders"], "bodyweight", 0, true, "dips"],
  // Back
  ["deadlift", "Deadlift", ["back", "hamstrings", "glutes"], ["quads"], "barbell", 5, true, "hinge"],
  ["barbell_row", "Barbell Row", ["back"], ["biceps"], "barbell", 2.5, true, "row_bent"],
  ["pull_up", "Pull-up", ["back"], ["biceps"], "bodyweight", 0, true, "pullup"],
  ["lat_pulldown", "Lat Pulldown", ["back"], ["biceps"], "cable", 2.5, true, "pulldown"],
  ["seated_cable_row", "Seated Cable Row", ["back"], ["biceps"], "cable", 2.5, true, "row_seated"],
  ["db_row", "One-arm Dumbbell Row", ["back"], ["biceps"], "dumbbell", 2.5, true, "row_bent"],
  ["t_bar_row", "T-bar Row", ["back"], ["biceps"], "barbell", 2.5, true, "row_bent"],
  ["chest_supported_row", "Chest-supported Row", ["back"], ["biceps"], "machine", 2.5, true, "row_bent"],
  ["straight_arm_pulldown", "Straight-arm Pulldown", ["back"], [], "cable", 2.5, false, "straight_arm"],
  ["face_pull", "Face Pull", ["shoulders"], ["back"], "cable", 2.5, false, "face_pull"],
  // Shoulders
  ["ohp", "Overhead Press", ["shoulders"], ["triceps"], "barbell", 2.5, true, "press_overhead"],
  ["db_shoulder_press", "Dumbbell Shoulder Press", ["shoulders"], ["triceps"], "dumbbell", 2.5, true, "press_seated"],
  ["machine_shoulder_press", "Machine Shoulder Press", ["shoulders"], ["triceps"], "machine", 2.5, true, "press_seated"],
  ["lateral_raise", "Dumbbell Lateral Raise", ["shoulders"], [], "dumbbell", 1, false, "raise_lateral"],
  ["cable_lateral_raise", "Cable Lateral Raise", ["shoulders"], [], "cable", 1, false, "raise_lateral"],
  ["rear_delt_fly", "Rear Delt Fly", ["shoulders"], ["back"], "dumbbell", 1, false, "rear_delt_bent"],
  // Arms
  ["barbell_curl", "Barbell Curl", ["biceps"], [], "barbell", 2.5, false, "curl"],
  ["db_curl", "Dumbbell Curl", ["biceps"], [], "dumbbell", 1, false, "curl"],
  ["hammer_curl", "Hammer Curl", ["biceps"], [], "dumbbell", 1, false, "curl"],
  ["incline_db_curl", "Incline Dumbbell Curl", ["biceps"], [], "dumbbell", 1, false, "curl"],
  ["preacher_curl", "Preacher Curl", ["biceps"], [], "machine", 2.5, false, "curl"],
  ["tricep_pushdown", "Triceps Pushdown", ["triceps"], [], "cable", 2.5, false, "pushdown"],
  ["overhead_tricep_ext", "Overhead Triceps Extension", ["triceps"], [], "cable", 2.5, false, "triceps_overhead"],
  ["skull_crusher", "Skull Crusher", ["triceps"], [], "barbell", 2.5, false, "skull"],
  ["close_grip_bench", "Close-grip Bench Press", ["triceps"], ["chest"], "barbell", 2.5, true, "bench"],
  // Legs
  ["squat", "Back Squat", ["quads", "glutes"], ["hamstrings", "back"], "barbell", 5, true, "squat_back"],
  ["front_squat", "Front Squat", ["quads"], ["glutes", "back"], "barbell", 2.5, true, "squat_front"],
  ["hack_squat", "Hack Squat", ["quads"], ["glutes"], "machine", 5, true, "squat_back"],
  ["leg_press", "Leg Press", ["quads", "glutes"], [], "machine", 5, true, "leg_press"],
  ["goblet_squat", "Goblet Squat", ["quads"], ["glutes"], "dumbbell", 2.5, true, "squat_front"],
  ["rdl", "Romanian Deadlift", ["hamstrings", "glutes"], ["back"], "barbell", 5, true, "hinge"],
  ["bulgarian_split_squat", "Bulgarian Split Squat", ["quads", "glutes"], [], "dumbbell", 2.5, true, "split_bench"],
  ["walking_lunge", "Walking Lunge", ["quads", "glutes"], ["hamstrings"], "dumbbell", 2.5, true, "lunge"],
  ["hip_thrust", "Hip Thrust", ["glutes"], ["hamstrings"], "barbell", 5, true, "hip_thrust"],
  ["leg_extension", "Leg Extension", ["quads"], [], "machine", 2.5, false, "leg_ext"],
  ["leg_curl", "Leg Curl", ["hamstrings"], [], "machine", 2.5, false, "leg_curl_seated"],
  ["standing_calf_raise", "Standing Calf Raise", ["calves"], [], "machine", 5, false, "calf"],
  ["seated_calf_raise", "Seated Calf Raise", ["calves"], [], "machine", 2.5, false, "calf_seated"],
  // Core
  ["hanging_leg_raise", "Hanging Leg Raise", ["abs"], [], "bodyweight", 0, false, "leg_raise_hang"],
  ["cable_crunch", "Cable Crunch", ["abs"], [], "cable", 2.5, false, "cable_crunch"],
  ["ab_wheel", "Ab Wheel Rollout", ["abs"], [], "bodyweight", 0, false, "ab_wheel"],
  ["plank", "Plank (reps = seconds)", ["abs"], [], "bodyweight", 0, false, "plank"],

  // ---- More choice: added so workouts can be customised (and done at home) ----
  // Chest
  ["decline_bench_press", "Decline Bench Press", ["chest"], ["triceps"], "barbell", 2.5, true, "bench"],
  ["db_fly", "Dumbbell Fly", ["chest"], ["shoulders"], "dumbbell", 1, false, "fly_lying"],
  ["incline_machine_press", "Incline Machine Press", ["chest"], ["shoulders", "triceps"], "machine", 2.5, true, "bench_incline"],
  ["smith_bench_press", "Smith Machine Bench Press", ["chest"], ["triceps", "shoulders"], "machine", 2.5, true, "bench"],
  ["diamond_push_up", "Diamond Push-up", ["triceps", "chest"], ["shoulders"], "bodyweight", 0, true, "pushup"],
  ["decline_push_up", "Decline Push-up (feet raised)", ["chest"], ["shoulders", "triceps"], "bodyweight", 0, true, "pushup"],
  // Back
  ["chin_up", "Chin-up", ["back", "biceps"], [], "bodyweight", 0, true, "pullup"],
  ["pendlay_row", "Pendlay Row", ["back"], ["biceps"], "barbell", 2.5, true, "row_bent"],
  ["machine_row", "Machine Row", ["back"], ["biceps"], "machine", 2.5, true, "row_seated"],
  ["close_grip_pulldown", "Close-grip Lat Pulldown", ["back"], ["biceps"], "cable", 2.5, true, "pulldown"],
  ["rack_pull", "Rack Pull", ["back", "glutes"], ["hamstrings"], "barbell", 5, true, "hinge"],
  ["trap_bar_deadlift", "Trap-bar Deadlift", ["quads", "glutes", "back"], ["hamstrings"], "barbell", 5, true, "hinge"],
  ["back_extension", "Back Extension", ["back"], ["glutes", "hamstrings"], "bodyweight", 0, false, "back_ext"],
  ["db_shrug", "Dumbbell Shrug", ["back"], [], "dumbbell", 2.5, false, "shrug"],
  ["barbell_shrug", "Barbell Shrug", ["back"], [], "barbell", 5, false, "shrug"],
  // Shoulders
  ["arnold_press", "Arnold Press", ["shoulders"], ["triceps"], "dumbbell", 1, true, "press_seated"],
  ["front_raise", "Front Raise", ["shoulders"], [], "dumbbell", 1, false, "raise_front"],
  ["upright_row", "Upright Row", ["shoulders"], ["back"], "barbell", 2.5, true, "upright_row"],
  ["reverse_pec_deck", "Reverse Pec Deck", ["shoulders"], ["back"], "machine", 2.5, false, "face_pull"],
  ["pike_push_up", "Pike Push-up", ["shoulders"], ["triceps"], "bodyweight", 0, true, "pike"],
  ["seated_db_lateral_raise", "Seated Lateral Raise", ["shoulders"], [], "dumbbell", 1, false, "raise_lateral"],
  // Arms
  ["ez_bar_curl", "EZ-bar Curl", ["biceps"], [], "barbell", 2.5, false, "curl"],
  ["cable_curl", "Cable Curl", ["biceps"], [], "cable", 2.5, false, "curl"],
  ["concentration_curl", "Concentration Curl", ["biceps"], [], "dumbbell", 1, false, "curl"],
  ["rope_pushdown", "Rope Pushdown", ["triceps"], [], "cable", 2.5, false, "pushdown"],
  ["db_kickback", "Dumbbell Kickback", ["triceps"], [], "dumbbell", 1, false, "triceps_kickback"],
  ["db_overhead_ext", "Dumbbell Overhead Extension", ["triceps"], [], "dumbbell", 1, false, "triceps_overhead"],
  ["bench_dip", "Bench Dip", ["triceps"], ["chest", "shoulders"], "bodyweight", 0, true, "dips"],
  // Legs
  ["bodyweight_squat", "Bodyweight Squat", ["quads", "glutes"], ["hamstrings"], "bodyweight", 0, true, "squat_bw"],
  ["smith_squat", "Smith Machine Squat", ["quads", "glutes"], ["hamstrings"], "machine", 5, true, "squat_back"],
  ["sumo_deadlift", "Sumo Deadlift", ["glutes", "quads", "back"], ["hamstrings"], "barbell", 5, true, "hinge"],
  ["good_morning", "Good Morning", ["hamstrings", "glutes"], ["back"], "barbell", 2.5, true, "hinge_back"],
  ["db_rdl", "Dumbbell Romanian Deadlift", ["hamstrings", "glutes"], ["back"], "dumbbell", 2.5, true, "hinge"],
  ["reverse_lunge", "Reverse Lunge", ["quads", "glutes"], ["hamstrings"], "dumbbell", 2.5, true, "lunge"],
  ["bodyweight_lunge", "Bodyweight Lunge", ["quads", "glutes"], ["hamstrings"], "bodyweight", 0, true, "lunge"],
  ["step_up", "Step-up", ["quads", "glutes"], ["hamstrings"], "dumbbell", 2.5, true, "step_up"],
  ["glute_bridge", "Glute Bridge", ["glutes"], ["hamstrings"], "bodyweight", 0, false, "bridge"],
  ["cable_kickback", "Cable Glute Kickback", ["glutes"], ["hamstrings"], "cable", 2.5, false, "kickback_glute"],
  ["lying_leg_curl", "Lying Leg Curl", ["hamstrings"], [], "machine", 2.5, false, "leg_curl_lying"],
  ["db_calf_raise", "Dumbbell Calf Raise", ["calves"], [], "dumbbell", 2.5, false, "calf"],
  // Core
  ["crunch", "Crunch", ["abs"], [], "bodyweight", 0, false, "crunch"],
  ["lying_leg_raise", "Lying Leg Raise", ["abs"], [], "bodyweight", 0, false, "leg_raise_lying"],
  ["hanging_knee_raise", "Hanging Knee Raise", ["abs"], [], "bodyweight", 0, false, "knee_raise_hang"],
  ["mountain_climber", "Mountain Climber (reps = seconds)", ["abs"], ["quads", "shoulders"], "bodyweight", 0, false, "mountain"],
];

export const EXERCISES: Exercise[] = rows.map(([id, name, primary, secondary, equipment, increment, compound, pattern]) => ({
  id, name, primary, secondary, equipment, increment, compound, pattern,
}));
export const EXERCISE_BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));
