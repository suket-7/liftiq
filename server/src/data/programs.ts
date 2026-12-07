export interface ProgramExercise { id: string; sets: number; repMin: number; repMax: number }
export interface ProgramDay { name: string; exercises: ProgramExercise[] }
export interface Program {
  id: string;
  name: string;
  level: "beginner" | "intermediate" | "advanced";
  daysPerWeek: number;
  description: string;
  /** What you need: a full gym, dumbbells only, or nothing. */
  equipment: "gym" | "dumbbells" | "bodyweight";
  /** Short tag shown on the program card. */
  focus: string;
  days: ProgramDay[];
}

const ex = (id: string, sets: number, repMin: number, repMax: number): ProgramExercise => ({ id, sets, repMin, repMax });

export const PROGRAMS: Program[] = [
  {
    id: "beginner_ab",
    equipment: "gym",
    focus: "Learn the lifts",
    name: "Beginner A/B",
    level: "beginner",
    daysPerWeek: 3,
    description: "Alternate A and B, 3 days a week (e.g. Mon/Wed/Fri). Learn the main lifts and add weight steadily.",
    days: [
      { name: "Workout A", exercises: [ex("squat", 3, 5, 8), ex("bench_press", 3, 5, 8), ex("barbell_row", 3, 6, 10), ex("lateral_raise", 2, 10, 15), ex("plank", 2, 30, 60)] },
      { name: "Workout B", exercises: [ex("rdl", 3, 6, 10), ex("ohp", 3, 6, 10), ex("lat_pulldown", 3, 8, 12), ex("leg_press", 2, 10, 15), ex("db_curl", 2, 10, 15)] },
    ],
  },
  {
    id: "full_body_3",
    equipment: "gym",
    focus: "Balanced",
    name: "Full Body x3",
    level: "intermediate",
    daysPerWeek: 3,
    description: "Three different full-body sessions a week. Each muscle trained ~3x/week.",
    days: [
      { name: "Full Body 1", exercises: [ex("squat", 3, 5, 8), ex("bench_press", 3, 6, 10), ex("seated_cable_row", 3, 8, 12), ex("lateral_raise", 3, 12, 20), ex("leg_curl", 2, 10, 15), ex("tricep_pushdown", 2, 10, 15)] },
      { name: "Full Body 2", exercises: [ex("deadlift", 3, 3, 6), ex("incline_db_press", 3, 8, 12), ex("pull_up", 3, 5, 10), ex("bulgarian_split_squat", 2, 8, 12), ex("db_curl", 2, 10, 15), ex("standing_calf_raise", 3, 10, 15)] },
      { name: "Full Body 3", exercises: [ex("leg_press", 3, 10, 15), ex("ohp", 3, 6, 10), ex("db_row", 3, 8, 12), ex("cable_fly", 2, 12, 15), ex("rdl", 2, 8, 12), ex("hanging_leg_raise", 2, 8, 15)] },
    ],
  },
  {
    id: "upper_lower_4",
    equipment: "gym",
    focus: "Muscle & strength",
    name: "Upper / Lower",
    level: "intermediate",
    daysPerWeek: 4,
    description: "Upper A, Lower A, rest, Upper B, Lower B. Each muscle trained 2x/week.",
    days: [
      { name: "Upper A", exercises: [ex("bench_press", 4, 5, 8), ex("barbell_row", 4, 6, 10), ex("db_shoulder_press", 3, 8, 12), ex("lat_pulldown", 3, 8, 12), ex("lateral_raise", 3, 12, 20), ex("tricep_pushdown", 2, 10, 15), ex("db_curl", 2, 10, 15)] },
      { name: "Lower A", exercises: [ex("squat", 4, 5, 8), ex("rdl", 3, 6, 10), ex("leg_extension", 3, 10, 15), ex("leg_curl", 3, 10, 15), ex("standing_calf_raise", 4, 8, 12), ex("cable_crunch", 3, 10, 15)] },
      { name: "Upper B", exercises: [ex("ohp", 3, 5, 8), ex("pull_up", 4, 5, 10), ex("incline_db_press", 3, 8, 12), ex("chest_supported_row", 3, 8, 12), ex("cable_lateral_raise", 3, 12, 20), ex("overhead_tricep_ext", 2, 10, 15), ex("hammer_curl", 2, 10, 15)] },
      { name: "Lower B", exercises: [ex("deadlift", 3, 3, 6), ex("leg_press", 3, 10, 15), ex("bulgarian_split_squat", 3, 8, 12), ex("leg_curl", 3, 10, 15), ex("seated_calf_raise", 4, 10, 15), ex("hanging_leg_raise", 3, 8, 15)] },
    ],
  },
  {
    id: "ppl_6",
    equipment: "gym",
    focus: "High volume",
    name: "Push / Pull / Legs",
    level: "advanced",
    daysPerWeek: 6,
    description: "Push, Pull, Legs, repeat, rest. High volume; best with good sleep and recovery.",
    days: [
      { name: "Push", exercises: [ex("bench_press", 4, 5, 8), ex("ohp", 3, 6, 10), ex("incline_db_press", 3, 8, 12), ex("lateral_raise", 4, 12, 20), ex("tricep_pushdown", 3, 10, 15), ex("overhead_tricep_ext", 2, 10, 15)] },
      { name: "Pull", exercises: [ex("deadlift", 3, 3, 6), ex("pull_up", 3, 5, 10), ex("barbell_row", 3, 6, 10), ex("face_pull", 3, 12, 20), ex("incline_db_curl", 3, 10, 15), ex("hammer_curl", 2, 10, 15)] },
      { name: "Legs", exercises: [ex("squat", 4, 5, 8), ex("rdl", 3, 6, 10), ex("leg_press", 3, 10, 15), ex("leg_curl", 3, 10, 15), ex("standing_calf_raise", 4, 8, 12), ex("cable_crunch", 3, 10, 15)] },
    ],
  },
  {
    id: "minimal_2",
    equipment: "gym",
    focus: "Busy schedule",
    name: "Minimal 2-day",
    level: "beginner",
    daysPerWeek: 2,
    description: "Two full-body sessions a week covering every muscle. Enough to build muscle when time is short.",
    days: [
      { name: "Full Body A", exercises: [ex("squat", 3, 5, 8), ex("bench_press", 3, 5, 8), ex("lat_pulldown", 3, 8, 12), ex("rdl", 2, 8, 10), ex("lateral_raise", 2, 12, 20)] },
      { name: "Full Body B", exercises: [ex("leg_press", 3, 10, 15), ex("ohp", 3, 6, 10), ex("seated_cable_row", 3, 8, 12), ex("hip_thrust", 2, 8, 12), ex("db_curl", 2, 10, 15), ex("plank", 2, 30, 60)] },
    ],
  },
  {
    id: "home_bw_3",
    equipment: "bodyweight",
    focus: "No equipment",
    name: "Home bodyweight",
    level: "beginner",
    daysPerWeek: 3,
    description: "Three sessions with no equipment. A doorframe pull-up bar helps on day C; skip pull-ups if you don't have one.",
    days: [
      { name: "Home A", exercises: [ex("bodyweight_squat", 3, 15, 25), ex("push_up", 3, 8, 20), ex("glute_bridge", 3, 12, 20), ex("pike_push_up", 3, 6, 12), ex("plank", 3, 30, 60)] },
      { name: "Home B", exercises: [ex("bodyweight_lunge", 3, 10, 15), ex("diamond_push_up", 3, 6, 15), ex("glute_bridge", 3, 15, 25), ex("bench_dip", 3, 8, 15), ex("lying_leg_raise", 3, 10, 15)] },
      { name: "Home C", exercises: [ex("bodyweight_squat", 4, 15, 25), ex("decline_push_up", 3, 8, 15), ex("bodyweight_lunge", 3, 10, 15), ex("pull_up", 3, 3, 8), ex("mountain_climber", 3, 30, 45)] },
    ],
  },
  {
    id: "home_db_3",
    equipment: "dumbbells",
    focus: "Home or small gym",
    name: "Home dumbbells",
    level: "intermediate",
    daysPerWeek: 3,
    description: "Three full-body sessions with just a pair of dumbbells. A bench helps for the presses.",
    days: [
      { name: "Dumbbell A", exercises: [ex("goblet_squat", 3, 8, 12), ex("db_bench_press", 3, 8, 12), ex("db_row", 3, 8, 12), ex("db_shoulder_press", 2, 8, 12), ex("db_curl", 2, 10, 15)] },
      { name: "Dumbbell B", exercises: [ex("db_rdl", 3, 8, 12), ex("reverse_lunge", 3, 8, 12), ex("incline_db_press", 3, 8, 12), ex("lateral_raise", 3, 12, 20), ex("db_overhead_ext", 2, 10, 15)] },
      { name: "Dumbbell C", exercises: [ex("bulgarian_split_squat", 3, 8, 12), ex("push_up", 3, 10, 20), ex("db_row", 3, 10, 15), ex("arnold_press", 3, 8, 12), ex("hammer_curl", 2, 10, 15), ex("db_calf_raise", 3, 12, 20)] },
    ],
  },
  {
    id: "glute_focus_4",
    equipment: "gym",
    focus: "Glutes & legs",
    name: "Glutes & legs focus",
    level: "intermediate",
    daysPerWeek: 4,
    description: "Two lower-body days built around the glutes, plus two upper-body days to keep the whole body balanced.",
    days: [
      { name: "Lower A", exercises: [ex("hip_thrust", 4, 6, 10), ex("rdl", 3, 8, 10), ex("bulgarian_split_squat", 3, 8, 12), ex("cable_kickback", 3, 12, 15), ex("leg_curl", 3, 10, 15)] },
      { name: "Upper A", exercises: [ex("db_bench_press", 3, 8, 12), ex("lat_pulldown", 3, 8, 12), ex("db_shoulder_press", 3, 8, 12), ex("seated_cable_row", 3, 10, 12), ex("lateral_raise", 3, 12, 20)] },
      { name: "Lower B", exercises: [ex("squat", 4, 6, 10), ex("hip_thrust", 3, 10, 15), ex("walking_lunge", 3, 10, 12), ex("leg_extension", 3, 12, 15), ex("standing_calf_raise", 3, 10, 15)] },
      { name: "Upper B", exercises: [ex("incline_db_press", 3, 8, 12), ex("chest_supported_row", 3, 8, 12), ex("face_pull", 3, 12, 20), ex("db_curl", 2, 10, 15), ex("tricep_pushdown", 2, 10, 15), ex("cable_crunch", 3, 10, 15)] },
    ],
  },
  {
    id: "strength_5x5",
    equipment: "gym",
    focus: "Strength",
    name: "Strength 5×5",
    level: "beginner",
    daysPerWeek: 3,
    description: "Alternate A and B three days a week. Five sets of five on the big barbell lifts; add weight whenever you get all 25 reps.",
    days: [
      { name: "5×5 A", exercises: [ex("squat", 5, 5, 5), ex("bench_press", 5, 5, 5), ex("barbell_row", 5, 5, 5)] },
      { name: "5×5 B", exercises: [ex("squat", 5, 5, 5), ex("ohp", 5, 5, 5), ex("deadlift", 1, 5, 5)] },
    ],
  },
  {
    id: "powerbuilding_4",
    equipment: "gym",
    focus: "Strength & size",
    name: "Powerbuilding",
    level: "advanced",
    daysPerWeek: 4,
    description: "Heavy low-rep work on one main lift each day, then bodybuilding work for size.",
    days: [
      { name: "Squat day", exercises: [ex("squat", 5, 3, 5), ex("leg_press", 3, 8, 12), ex("rdl", 3, 8, 10), ex("leg_curl", 3, 10, 15), ex("cable_crunch", 3, 10, 15)] },
      { name: "Bench day", exercises: [ex("bench_press", 5, 3, 5), ex("incline_db_press", 3, 8, 12), ex("db_row", 3, 8, 12), ex("lateral_raise", 3, 12, 20), ex("tricep_pushdown", 3, 10, 15)] },
      { name: "Deadlift day", exercises: [ex("deadlift", 4, 2, 4), ex("pull_up", 4, 5, 10), ex("barbell_row", 3, 6, 10), ex("face_pull", 3, 12, 20), ex("hammer_curl", 3, 10, 15)] },
      { name: "Press day", exercises: [ex("ohp", 4, 4, 6), ex("close_grip_bench", 3, 6, 10), ex("chest_supported_row", 3, 8, 12), ex("cable_lateral_raise", 3, 12, 20), ex("db_curl", 3, 10, 15)] },
    ],
  },
  {
    id: "bro_split_5",
    equipment: "gym",
    focus: "Body-part split",
    name: "Body-part split",
    level: "intermediate",
    daysPerWeek: 5,
    description: "One muscle group a day: chest, back, shoulders, legs, arms. Lots of variety for each muscle.",
    days: [
      { name: "Chest", exercises: [ex("bench_press", 4, 6, 10), ex("incline_db_press", 3, 8, 12), ex("machine_chest_press", 3, 10, 12), ex("cable_fly", 3, 12, 15), ex("dips", 2, 8, 15)] },
      { name: "Back", exercises: [ex("deadlift", 3, 4, 6), ex("pull_up", 3, 5, 10), ex("barbell_row", 3, 8, 10), ex("seated_cable_row", 3, 10, 12), ex("straight_arm_pulldown", 2, 12, 15)] },
      { name: "Shoulders", exercises: [ex("ohp", 4, 6, 10), ex("lateral_raise", 4, 12, 20), ex("rear_delt_fly", 3, 12, 20), ex("upright_row", 3, 10, 12), ex("db_shrug", 3, 10, 15)] },
      { name: "Legs", exercises: [ex("squat", 4, 6, 10), ex("leg_press", 3, 10, 15), ex("rdl", 3, 8, 10), ex("leg_extension", 3, 12, 15), ex("leg_curl", 3, 10, 15), ex("standing_calf_raise", 4, 10, 15)] },
      { name: "Arms", exercises: [ex("close_grip_bench", 3, 6, 10), ex("barbell_curl", 3, 8, 12), ex("skull_crusher", 3, 8, 12), ex("incline_db_curl", 3, 10, 15), ex("rope_pushdown", 3, 12, 15), ex("hammer_curl", 2, 10, 15)] },
    ],
  },
  {
    id: "athletic_3",
    equipment: "gym",
    focus: "Sports & athletic",
    name: "Athletic",
    level: "intermediate",
    daysPerWeek: 3,
    description: "Strength and single-leg work for people who also play a sport. Keeps sets low so you stay fresh for games.",
    days: [
      { name: "Athletic A", exercises: [ex("trap_bar_deadlift", 4, 3, 6), ex("step_up", 3, 8, 10), ex("db_bench_press", 3, 6, 10), ex("pull_up", 3, 5, 8), ex("plank", 3, 30, 45)] },
      { name: "Athletic B", exercises: [ex("front_squat", 4, 4, 6), ex("reverse_lunge", 3, 8, 10), ex("db_shoulder_press", 3, 6, 10), ex("db_row", 3, 8, 10), ex("hanging_knee_raise", 3, 10, 15)] },
      { name: "Athletic C", exercises: [ex("hip_thrust", 3, 6, 10), ex("bulgarian_split_squat", 3, 8, 10), ex("push_up", 3, 10, 20), ex("chin_up", 3, 5, 8), ex("mountain_climber", 3, 30, 45)] },
    ],
  },
];
export const PROGRAM_BY_ID = new Map(PROGRAMS.map((p) => [p.id, p]));
