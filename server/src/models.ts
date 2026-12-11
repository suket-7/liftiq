import mongoose, { Schema, type InferSchemaType, Types } from "mongoose";

/** Nutrients per 100 g (or per 100 ml for drinks). Micros in mg unless noted. */
export const NUTRIENT_KEYS = [
  "kcal", "protein", "carbs", "fat", "fiber",
  "iron", "calcium", "b12", "vitD", "sodium", "potassium", "magnesium", "zinc",
] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];
export type Nutrients = Record<NutrientKey, number>;

const nutrientsShape = Object.fromEntries(
  NUTRIENT_KEYS.map((k) => [k, { type: Number, default: 0 }]),
) as Record<NutrientKey, { type: NumberConstructor; default: number }>;
const NutrientsSchema = new Schema(nutrientsShape, { _id: false });

// ---------- User ----------
const UserSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    onboarded: { type: Boolean, default: false },
    /** Bumped on password change/reset and "log out everywhere"; tokens carrying an older version stop working. */
    tokenVersion: { type: Number, default: 0 },
    /** Wrong passwords in a row. Reaching the limit locks password logins for a while (see checkPassword). */
    loginFails: { type: Number, default: 0 },
    lockedUntil: Date,
    /** When the user proved they own the email address. Unset = must enter an emailed code before logging in. */
    emailVerifiedAt: Date,
    /** Pending email verification: bcrypt hash of the code, expiry, wrong guesses, and sends in the current hour. */
    verify: {
      codeHash: String,
      expiresAt: Date,
      attempts: { type: Number, default: 0 },
      sentAt: Date,
      windowStart: Date,
      sends: { type: Number, default: 0 },
    },
    /** Pending password reset: bcrypt hash of the emailed code, expiry, and wrong guesses so far. */
    reset: {
      codeHash: String,
      expiresAt: Date,
      attempts: { type: Number, default: 0 },
    },
    /** Health disclaimer accepted (shown during onboarding). */
    disclaimerAcceptedAt: Date,
    /** Consent to send this user's data to the third-party AI provider for coaching. */
    aiConsentAt: Date,
    /** Consent to send food photos to the photo-recognition provider. */
    photoConsentAt: Date,
    /** When the user finished (or skipped) the first-run app tour. Unset = show it. */
    tourSeenAt: Date,
    /** Code other people enter to add this user as a friend, or as their trainer. Made on first use. */
    inviteCode: { type: String, unique: true, sparse: true },
    /** Trainer mode: clients can link to this user with the invite code and share their logs. */
    isTrainer: Boolean,
    /** A fast the user is keeping (Navratri, Ekadashi, Ramzan, a Jain fast...), up to and including `until`. */
    fasting: { kind: { type: String, enum: ["navratri", "ekadashi", "ramzan", "jain", "other"] }, until: String },
    /** Exercise ids the user starred; shown first when adding exercises. */
    favoriteExercises: { type: [String], default: [] },
    profile: {
      sex: { type: String, enum: ["male", "female"] },
      birthYear: Number,
      heightCm: Number,
      weightKg: Number,
      goal: { type: String, enum: ["cut", "maintain", "bulk"] },
      activityLevel: { type: String, enum: ["sedentary", "light", "moderate", "very"] },
      experience: { type: String, enum: ["beginner", "intermediate", "advanced"] },
      diet: { type: String, enum: ["veg", "eggetarian", "nonveg", "jain"] },
      trainingDaysPerWeek: Number,
      programId: String,
      stepGoal: { type: Number, default: 8000 },
      /** Daily water goal in ml. Unset = about 35 ml per kg of body weight. */
      waterGoalMl: Number,
      sleepGoalHours: { type: Number, default: 8 },
    },
  },
  { timestamps: true },
);
export type UserDoc = InferSchemaType<typeof UserSchema> & { _id: Types.ObjectId };
export const User = mongoose.model("User", UserSchema);

// ---------- Food ----------
const FoodSchema = new Schema(
  {
    name: { type: String, required: true },
    aliases: [String],
    category: String,
    diet: { type: String, enum: ["veg", "egg", "nonveg"], default: "veg" },
    jainFriendly: { type: Boolean, default: false },
    per100g: { type: NutrientsSchema, required: true },
    servings: [{ label: String, grams: Number, _id: false }],
    source: { type: String, enum: ["seed", "openfoodfacts", "user"], default: "seed" },
    barcode: { type: String, index: true, sparse: true },
    brand: String,
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    /** Checked by a reviewer against an official source (IFCT 2017 or the packet label). */
    verified: { type: Boolean, default: false },
    verifiedAt: Date,
  },
  { timestamps: true },
);
FoodSchema.index({ name: "text", aliases: "text" });
// One shared Open Food Facts entry per barcode, even when two people scan a new product at once.
// (Foods users type in from a label may share a barcode: each user can have their own.)
FoodSchema.index({ barcode: 1 }, { unique: true, partialFilterExpression: { source: "openfoodfacts" }, name: "barcode_openfoodfacts_unique" });
export const Food = mongoose.model("Food", FoodSchema);

// ---------- Problems users report with a food's values ----------
const FoodReportSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    food: { type: Schema.Types.ObjectId, ref: "Food", required: true, index: true },
    foodName: { type: String, required: true },
    reason: { type: String, enum: ["wrong_values", "wrong_name", "duplicate", "other"], required: true },
    note: String,
    status: { type: String, enum: ["open", "fixed", "dismissed"], default: "open", index: true },
  },
  { timestamps: true },
);
export const FoodReport = mongoose.model("FoodReport", FoodReportSchema);

// ---------- Food log ----------
const FoodLogSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: String, required: true }, // YYYY-MM-DD (user's local day)
    meal: { type: String, enum: ["breakfast", "lunch", "snacks", "dinner"], required: true },
    food: { type: Schema.Types.ObjectId, ref: "Food" },
    foodName: { type: String, required: true },
    grams: { type: Number, required: true },
    servingLabel: String,
    quantity: Number,
    nutrients: { type: NutrientsSchema, required: true }, // snapshot for this entry
    /** Set by the app for entries made offline, so a retried upload isn't logged twice. */
    clientId: String,
  },
  { timestamps: true },
);
FoodLogSchema.index({ user: 1, date: 1 });
FoodLogSchema.index({ user: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: "string" } } });
export const FoodLog = mongoose.model("FoodLog", FoodLogSchema);

// ---------- Workout ----------
const SetSchema = new Schema(
  {
    weight: { type: Number, default: 0 },
    reps: { type: Number, default: 0 },
    rir: { type: Number, min: 0, max: 10 },
    warmup: { type: Boolean, default: false },
    done: { type: Boolean, default: false },
  },
  { _id: false },
);
const WorkoutExerciseSchema = new Schema(
  {
    exerciseId: { type: String, required: true },
    /** Exercises sharing a group letter are done as a superset (no rest between them). */
    group: String,
    repMin: Number,
    repMax: Number,
    sets: [SetSchema],
  },
  { _id: false },
);
const WorkoutSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: String, required: true },
    programId: String,
    dayName: String,
    startedAt: { type: Date, default: Date.now },
    finishedAt: Date,
    exercises: [WorkoutExerciseSchema],
    notes: String,
  },
  { timestamps: true },
);
WorkoutSchema.index({ user: 1, date: -1 });
export const Workout = mongoose.model("Workout", WorkoutSchema);

// ---------- My workouts (routines the user builds and can start any time) ----------
const RoutineSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true },
    exercises: [{
      exerciseId: { type: String, required: true },
      group: String,
      sets: { type: Number, required: true },
      repMin: { type: Number, required: true },
      repMax: { type: Number, required: true },
      _id: false,
    }],
    /** When it was last started, so the most used float to the top. */
    lastUsedAt: Date,
  },
  { timestamps: true },
);
export const Routine = mongoose.model("Routine", RoutineSchema);

// ---------- Saved meals ("my usual breakfast": several foods logged in one tap) ----------
const SavedMealSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true },
    items: [{
      food: { type: Schema.Types.ObjectId, ref: "Food", required: true },
      foodName: { type: String, required: true },
      servingLabel: { type: String, required: true },
      quantity: { type: Number, required: true },
      _id: false,
    }],
  },
  { timestamps: true },
);
export const SavedMeal = mongoose.model("SavedMeal", SavedMealSchema);

// ---------- Recipes (home dishes built from ingredients; each becomes a private Food) ----------
const RecipeSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true },
    ingredients: [{
      food: { type: Schema.Types.ObjectId, ref: "Food", required: true },
      foodName: { type: String, required: true },
      grams: { type: Number, required: true },
      _id: false,
    }],
    /** Weight of the whole dish after cooking (water is gained or lost). Unset = sum of ingredients. */
    cookedGrams: Number,
    /** Grams in one serving, e.g. a katori. */
    servingGrams: { type: Number, default: 150 },
    servingLabel: { type: String, default: "1 katori" },
    /** The Food this recipe is logged as (kept in step with the ingredients). */
    food: { type: Schema.Types.ObjectId, ref: "Food" },
  },
  { timestamps: true },
);
export const Recipe = mongoose.model("Recipe", RecipeSchema);

// ---------- Per-exercise notes ("seat height 4", "use the narrow grip") ----------
const ExerciseNoteSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    exerciseId: { type: String, required: true },
    text: { type: String, required: true },
  },
  { timestamps: true },
);
ExerciseNoteSchema.index({ user: 1, exerciseId: 1 }, { unique: true });
export const ExerciseNote = mongoose.model("ExerciseNote", ExerciseNoteSchema);

// ---------- Daily logs (one per user per day) ----------
const dayKey = {
  user: { type: Schema.Types.ObjectId, ref: "User", required: true },
  date: { type: String, required: true },
} as const;

const WeightLogSchema = new Schema({ ...dayKey, kg: { type: Number, required: true } }, { timestamps: true });
WeightLogSchema.index({ user: 1, date: 1 }, { unique: true });
export const WeightLog = mongoose.model("WeightLog", WeightLogSchema);

const StepLogSchema = new Schema(
  { ...dayKey, steps: { type: Number, required: true }, source: { type: String, default: "phone" } },
  { timestamps: true },
);
StepLogSchema.index({ user: 1, date: 1 }, { unique: true });
export const StepLog = mongoose.model("StepLog", StepLogSchema);

/** Body measurements in cm (and body-fat %), at most one entry per day. */
const MeasurementSchema = new Schema(
  { ...dayKey, waist: Number, chest: Number, hips: Number, arm: Number, thigh: Number, neck: Number, bodyFat: Number },
  { timestamps: true },
);
MeasurementSchema.index({ user: 1, date: 1 }, { unique: true });
export const Measurement = mongoose.model("Measurement", MeasurementSchema);

/** Cardio and sports sessions (several per day allowed). */
const CardioLogSchema = new Schema(
  {
    ...dayKey,
    activity: { type: String, required: true },
    minutes: { type: Number, required: true },
    intensity: { type: String, enum: ["easy", "moderate", "hard"], required: true },
    distanceKm: Number,
    /** Estimated calories at the time of logging (MET × kg × hours). */
    kcal: { type: Number, required: true },
    notes: String,
  },
  { timestamps: true },
);
CardioLogSchema.index({ user: 1, date: -1 });
export const CardioLog = mongoose.model("CardioLog", CardioLogSchema);

/** Water drunk in a day, in millilitres. */
const WaterLogSchema = new Schema({ ...dayKey, ml: { type: Number, required: true } }, { timestamps: true });
WaterLogSchema.index({ user: 1, date: 1 }, { unique: true });
export const WaterLog = mongoose.model("WaterLog", WaterLogSchema);

/** Sleep + morning check-in (all ratings 1-5). */
const RecoveryLogSchema = new Schema(
  {
    ...dayKey,
    sleepHours: Number,
    sleepQuality: Number,
    bedtime: String, // "23:30"
    wakeTime: String, // "07:00"
    soreness: Number, // 1 = none, 5 = very sore
    energy: Number, // 1 = drained, 5 = great
    stress: Number, // 1 = calm, 5 = very stressed
    motivation: Number, // 1 = none, 5 = fired up
    /** Resting heart rate (bpm) from Health Connect / Apple Health. */
    restingHr: Number,
    /** Where sleepHours came from: "manual" (check-in) or "health" (synced). Synced values never overwrite manual ones. */
    sleepSource: String,
    /**
     * Phone use during the sleep window, read on the phone from Android's usage access. Only these totals are
     * stored: which apps were used stays on the phone.
     */
    phoneScreenMinutes: Number,
    phonePickups: Number,
    phoneLongestDarkMinutes: Number,
  },
  { timestamps: true },
);
RecoveryLogSchema.index({ user: 1, date: 1 }, { unique: true });
export const RecoveryLog = mongoose.model("RecoveryLog", RecoveryLogSchema);

// ---------- Coach chat ----------
const CoachMessageSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true },
  },
  { timestamps: true },
);
export const CoachMessage = mongoose.model("CoachMessage", CoachMessageSchema);

// ---------- AI coach usage (only for the daily limit; auto-deleted after 2 days, no message text stored) ----------
// Separate from CoachMessage so clearing the chat doesn't reset the limit.
const CoachUseSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 48 },
  },
);
export const CoachUse = mongoose.model("CoachUse", CoachUseSchema);

// ---------- Photo scans (only for the daily limit; auto-deleted after 2 days, no image stored) ----------
const PhotoScanSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    provider: String,
    createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 48 },
  },
);
export const PhotoScan = mongoose.model("PhotoScan", PhotoScanSchema);

// ---------- Weekly review (one per user per Monday-to-Sunday week, written once and then kept) ----------
const WeeklyReviewSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    weekStart: { type: String, required: true }, // Monday, YYYY-MM-DD
    stats: { type: Schema.Types.Mixed, required: true },
    text: { type: String, required: true },
    /** "mock" for the rule-based review; an AI review replaces it when the AI coach is on and allowed. */
    provider: { type: String, required: true },
  },
  { timestamps: true },
);
WeeklyReviewSchema.index({ user: 1, weekStart: 1 }, { unique: true });
export const WeeklyReview = mongoose.model("WeeklyReview", WeeklyReviewSchema);

// ---------- Friends and trainers ----------
/**
 * A link between two users. "friend": both see each other's weekly totals (workouts, hard sets, logging streak).
 * "trainer": `a` is the trainer and `b` the client, who agreed to share their detailed logs with `a`.
 * Either side can remove the link; deleting an account removes all of its links.
 */
const ConnectionSchema = new Schema(
  {
    kind: { type: String, enum: ["friend", "trainer"], required: true },
    a: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    b: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  },
  { timestamps: true },
);
ConnectionSchema.index({ kind: 1, a: 1, b: 1 }, { unique: true });
export const Connection = mongoose.model("Connection", ConnectionSchema);

/** A short message from a trainer to a client, shown on the client's Today screen. */
const TrainerNoteSchema = new Schema(
  {
    trainer: { type: Schema.Types.ObjectId, ref: "User", required: true },
    client: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    text: { type: String, required: true },
    readAt: Date,
  },
  { timestamps: true },
);
export const TrainerNote = mongoose.model("TrainerNote", TrainerNoteSchema);
