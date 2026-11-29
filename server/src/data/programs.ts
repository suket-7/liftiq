export interface ProgramExercise { id: string; sets: number; repMin: number; repMax: number }
export interface ProgramDay { name: string; exercises: ProgramExercise[] }
export interface Program {
  id: string;
  name: string;
  level: "beginner" | "intermediate" | "advanced";
  daysPerWeek: number;
  description: string;
  days: ProgramDay[];
}

const ex = (id: string, sets: number, repMin: number, repMax: number): ProgramExercise => ({ id, sets, repMin, repMax });

export const PROGRAMS: Program[] = [
  {
    id: "beginner_ab",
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
];
export const PROGRAM_BY_ID = new Map(PROGRAMS.map((p) => [p.id, p]));
