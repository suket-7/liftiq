import { Router } from "express";
import { z } from "zod";
import { EXERCISE_BY_ID, EXERCISES } from "../data/exercises";
import { PROGRAMS } from "../data/programs";
import { generatePlan } from "../services/generator";
import { auth, dateSchema, HttpError, me, parse } from "../http";
import { ExerciseNote, Routine, User, Workout, type UserDoc } from "../models";
import { nextWorkout, readinessFor, targetsFor } from "../services/snapshot";
import { bestE1rm, e1rm, setsByMuscle, suggestNext, workingSets, type SetLike, type WorkoutLike } from "../services/training";
import { addDays, dateParam } from "../services/dates";

const r = Router();
r.use(auth);

const MAX_ROUTINES = 30;

r.get("/exercises", (_req, res) => res.json({ exercises: EXERCISES }));
r.get("/programs", (_req, res) => res.json({ programs: PROGRAMS }));

/**
 * Builds a plan from a few answers. With save: true it is stored as "My workouts"
 * (replacing a plan generated earlier), ready to start any day.
 */
const PLAN_PREFIX = "My plan · ";
r.post("/programs/generate", async (req, res) => {
  const body = parse(z.object({
    days: z.number().int().min(2).max(6),
    equipment: z.enum(["gym", "dumbbells", "bodyweight"]),
    focus: z.enum(["balanced", "upper", "glutes", "strength"]).default("balanced"),
    level: z.enum(["beginner", "intermediate", "advanced"]).default("intermediate"),
    save: z.boolean().default(false),
  }), req.body);
  const plan = generatePlan(body);
  if (body.save) {
    const others = await Routine.countDocuments({ user: me(req)._id, name: { $not: new RegExp(`^${PLAN_PREFIX}`) } });
    if (others + plan.days.length > MAX_ROUTINES) throw new HttpError(400, `Saving this plan would go over ${MAX_ROUTINES} saved workouts. Delete a few first.`);
    await Routine.deleteMany({ user: me(req)._id, name: new RegExp(`^${PLAN_PREFIX}`) });
    await Routine.insertMany(plan.days.map((d) => ({ user: me(req)._id, name: PLAN_PREFIX + d.name, exercises: d.exercises })));
  }
  res.json({ plan: { ...plan, days: plan.days.map((d) => ({ ...d, exercises: d.exercises.map((e) => ({ ...e, name: EXERCISE_BY_ID.get(e.exerciseId)!.name })) })) }, saved: body.save });
});

/** Today's planned session, adjusted for readiness. */
r.get("/workouts/next", async (req, res) => {
  const date = dateParam(req.query.date);
  const { targets } = await targetsFor(me(req), date);
  const readiness = await readinessFor(me(req), date, targets);
  res.json({ ...(await nextWorkout(me(req), date, readiness.band)), readiness: { score: readiness.score, band: readiness.band, headline: readiness.headline } });
});

const setSchema = z.object({
  weight: z.number().min(0).max(1000),
  reps: z.number().int().min(0).max(200),
  rir: z.number().int().min(0).max(10).nullable().optional(),
  warmup: z.boolean().optional(),
  done: z.boolean().optional(),
});
/** Superset letter: exercises sharing one are done back to back. */
const groupSchema = z.string().regex(/^[A-Z]$/).nullable().optional();
const exerciseSchema = z.object({
  exerciseId: z.string().refine((id) => EXERCISE_BY_ID.has(id), "unknown exercise"),
  group: groupSchema,
  repMin: z.number().int().optional(),
  repMax: z.number().int().optional(),
  sets: z.array(setSchema).max(20),
});

// ---------- Favourite exercises ----------
r.put("/me/favorites", async (req, res) => {
  const body = parse(z.object({ exerciseId: z.string().refine((id) => EXERCISE_BY_ID.has(id), "unknown exercise"), favorite: z.boolean() }), req.body);
  const update = body.favorite ? { $addToSet: { favoriteExercises: body.exerciseId } } : { $pull: { favoriteExercises: body.exerciseId } };
  const updated = await User.findByIdAndUpdate(me(req)._id, update, { returnDocument: "after" }).lean<UserDoc>();
  res.json({ favoriteExercises: updated?.favoriteExercises ?? [] });
});

// ---------- My workouts (routines) ----------
const routineSchema = z.object({
  name: z.string().trim().min(1, "give it a name").max(60),
  exercises: z.array(z.object({
    exerciseId: z.string().refine((id) => EXERCISE_BY_ID.has(id), "unknown exercise"),
    group: groupSchema,
    sets: z.number().int().min(1).max(10),
    repMin: z.number().int().min(1).max(100),
    repMax: z.number().int().min(1).max(100),
  }).refine((e) => e.repMax >= e.repMin, "the highest reps can't be below the lowest")).min(1, "add at least one exercise").max(20),
});

r.get("/routines", async (req, res) => {
  const routines = await Routine.find({ user: me(req)._id }).sort({ lastUsedAt: -1, updatedAt: -1 }).lean();
  res.json({ routines });
});

r.post("/routines", async (req, res) => {
  const body = parse(routineSchema, req.body);
  if (await Routine.countDocuments({ user: me(req)._id }) >= MAX_ROUTINES) throw new HttpError(400, `You can save up to ${MAX_ROUTINES} workouts. Delete one you don't use first.`);
  const routine = await Routine.create({ ...body, user: me(req)._id });
  res.status(201).json({ routine: routine.toObject() });
});

r.put("/routines/:id", async (req, res) => {
  const body = parse(routineSchema, req.body);
  const routine = await Routine.findOneAndUpdate({ _id: req.params.id, user: me(req)._id }, body, { returnDocument: "after" }).lean();
  if (!routine) throw new HttpError(404, "Workout not found");
  res.json({ routine });
});

r.delete("/routines/:id", async (req, res) => {
  const out = await Routine.deleteOne({ _id: req.params.id, user: me(req)._id });
  if (!out.deletedCount) throw new HttpError(404, "Workout not found");
  res.json({ ok: true });
});

/** Start a workout: from one of the user's routines (routineId), the planned session (fromPlan), or empty. */
r.post("/workouts", async (req, res) => {
  const body = parse(z.object({
    date: dateSchema, fromPlan: z.boolean().default(true), routineId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
  }), req.body);
  const user = me(req);
  const open = await Workout.findOne({ user: user._id, finishedAt: null }).lean();
  if (open) return res.json({ workout: open, resumed: true });

  if (body.routineId) {
    const routine = await Routine.findOneAndUpdate({ _id: body.routineId, user: user._id }, { lastUsedAt: new Date() }, { returnDocument: "after" }).lean();
    if (!routine) throw new HttpError(404, "Workout not found");
    const { targets } = await targetsFor(user, body.date);
    const readiness = await readinessFor(user, body.date, targets);
    // Suggested weights come from the last time each exercise was done, the same way as for programs.
    const history = await Workout.find(
      { user: user._id, finishedAt: { $ne: null }, "exercises.exerciseId": { $in: routine.exercises.map((e) => e.exerciseId) } },
      { "exercises.exerciseId": 1, "exercises.sets": 1 },
    ).sort({ date: -1, startedAt: -1 }).limit(60).lean();
    const w = await Workout.create({
      user: user._id, date: body.date, dayName: routine.name,
      exercises: routine.exercises.map((e) => {
        const lastSets = history.find((h) => h.exercises.some((x) => x.exerciseId === e.exerciseId))
          ?.exercises.find((x) => x.exerciseId === e.exerciseId)?.sets as SetLike[] | undefined;
        const s = suggestNext(EXERCISE_BY_ID.get(e.exerciseId)!, e.repMin, e.repMax, lastSets ?? null, readiness.band);
        const sets = readiness.band === "low" ? Math.max(1, e.sets - 1) : e.sets;
        return { exerciseId: e.exerciseId, group: e.group ?? undefined, repMin: e.repMin, repMax: e.repMax, sets: Array.from({ length: sets }, () => ({ weight: s.weight ?? 0, reps: s.reps, rir: null, done: false })) };
      }),
    });
    return res.status(201).json({ workout: w.toObject() });
  }

  if (!body.fromPlan) {
    const w = await Workout.create({ user: user._id, date: body.date, dayName: "Custom workout", exercises: [] });
    return res.status(201).json({ workout: w.toObject() });
  }
  const { targets } = await targetsFor(user, body.date);
  const readiness = await readinessFor(user, body.date, targets);
  const plan = await nextWorkout(user, body.date, readiness.band);
  const w = await Workout.create({
    user: user._id, date: body.date, programId: plan.program.id, dayName: plan.dayName,
    exercises: plan.exercises.map((e) => ({
      exerciseId: e.exerciseId, repMin: e.repMin, repMax: e.repMax,
      sets: Array.from({ length: e.sets }, () => ({ weight: e.suggestion.weight ?? 0, reps: e.suggestion.reps, rir: null, done: false })),
    })),
  });
  res.status(201).json({ workout: w.toObject(), plan });
});

r.get("/workouts/active", async (req, res) => {
  res.json({ workout: await Workout.findOne({ user: me(req)._id, finishedAt: null }).lean() });
});

r.get("/workouts", async (req, res) => {
  const list = await Workout.find({ user: me(req)._id, finishedAt: { $ne: null } }).sort({ date: -1, startedAt: -1 }).limit(50).lean();
  res.json({
    workouts: list.map((w) => ({
      _id: w._id, date: w.date, dayName: w.dayName, startedAt: w.startedAt, finishedAt: w.finishedAt,
      exerciseCount: w.exercises.length,
      setCount: w.exercises.reduce((n, e) => n + workingSets(e.sets as SetLike[]).length, 0),
      volumeKg: Math.round(w.exercises.reduce((n, e) => n + workingSets(e.sets as SetLike[]).reduce((m, s) => m + (s.weight ?? 0) * (s.reps ?? 0), 0), 0)),
    })),
  });
});

r.get("/workouts/:id", async (req, res) => {
  const w = await Workout.findOne({ _id: req.params.id, user: me(req)._id }).lean();
  if (!w) throw new HttpError(404, "Workout not found");
  res.json({ workout: w });
});

/** Save progress (sent as the user logs sets). finish=true ends the workout. */
r.put("/workouts/:id", async (req, res) => {
  const body = parse(z.object({ exercises: z.array(exerciseSchema).max(30), notes: z.string().max(2000).optional(), finish: z.boolean().optional() }), req.body);
  const w = await Workout.findOne({ _id: req.params.id, user: me(req)._id });
  if (!w) throw new HttpError(404, "Workout not found");
  w.set("exercises", body.exercises);
  if (body.notes !== undefined) w.notes = body.notes;
  if (body.finish) w.finishedAt = new Date();
  await w.save();

  let prs: Array<{ exerciseId: string; name: string; e1rm: number; previous: number }> = [];
  if (body.finish) {
    const ids = body.exercises.map((e) => e.exerciseId);
    // Only the matching exercises of past workouts, not whole documents.
    const previous = await Workout.aggregate<{ exercises: Array<{ exerciseId: string; sets: SetLike[] }> }>([
      { $match: { user: me(req)._id, _id: { $ne: w._id }, "exercises.exerciseId": { $in: ids } } },
      { $project: { _id: 0, exercises: { $filter: { input: "$exercises", cond: { $in: ["$$this.exerciseId", ids] } } } } },
    ]);
    prs = body.exercises.flatMap((e) => {
      const now = bestE1rm(e.sets);
      const before = Math.max(0, ...previous.flatMap((p) => p.exercises.filter((x) => x.exerciseId === e.exerciseId).map((x) => bestE1rm(x.sets as SetLike[]))));
      return now > before && before > 0 ? [{ exerciseId: e.exerciseId, name: EXERCISE_BY_ID.get(e.exerciseId)!.name, e1rm: now, previous: before }] : [];
    });
  }
  res.json({ workout: w.toObject(), prs });
});

r.delete("/workouts/:id", async (req, res) => {
  const out = await Workout.deleteOne({ _id: req.params.id, user: me(req)._id });
  if (!out.deletedCount) throw new HttpError(404, "Workout not found");
  res.json({ ok: true });
});

/** Per-session best e1RM for one exercise, for strength charts. */
r.get("/stats/exercise/:exerciseId", async (req, res) => {
  const id = req.params.exerciseId;
  if (!EXERCISE_BY_ID.has(id)) throw new HttpError(404, "Unknown exercise");
  // "exercises.$" returns only the matching exercise of each workout.
  const list = await Workout.find({ user: me(req)._id, finishedAt: { $ne: null }, "exercises.exerciseId": id }, { date: 1, "exercises.$": 1 }).sort({ date: 1 }).lean();
  const sessions = list.map((w) => {
    const sets = workingSets(w.exercises.find((e) => e.exerciseId === id)!.sets as SetLike[]);
    const best = sets.reduce((b, s) => (e1rm(s.weight ?? 0, s.reps ?? 0, s.rir) > e1rm(b.weight ?? 0, b.reps ?? 0, b.rir) ? s : b), sets[0] ?? {});
    const rirs = sets.map((s) => s.rir).filter((x): x is number => x != null);
    return {
      workoutId: String(w._id), date: w.date, e1rm: bestE1rm(sets),
      topSet: sets.length ? { weight: best.weight ?? 0, reps: best.reps ?? 0, rir: best.rir ?? null } : null,
      sets: sets.map((s) => ({ weight: s.weight ?? 0, reps: s.reps ?? 0, rir: s.rir ?? null })),
      volume: Math.round(sets.reduce((n, s) => n + (s.weight ?? 0) * (s.reps ?? 0), 0)),
      avgRir: rirs.length ? Math.round((rirs.reduce((x, y) => x + y, 0) / rirs.length) * 10) / 10 : null,
    };
  }).filter((p) => p.sets.length);

  // Records: heaviest weight lifted for at least 1, 5 and 10 reps, best estimated 1RM, best single set by volume.
  const all = sessions.flatMap((p) => p.sets.map((s) => ({ ...s, date: p.date })));
  const heaviest = (minReps: number) => all.filter((s) => s.reps >= minReps).reduce<typeof all[number] | null>((b, s) => (!b || s.weight > b.weight ? s : b), null);
  const bestSession = sessions.reduce<typeof sessions[number] | null>((b, p) => (!b || p.e1rm > b.e1rm ? p : b), null);
  const bestVolume = all.reduce<typeof all[number] | null>((b, s) => (!b || s.weight * s.reps > b.weight * b.reps ? s : b), null);
  const rec = (s: typeof all[number] | null) => (s && s.weight > 0 ? { weight: s.weight, reps: s.reps, date: s.date } : null);

  res.json({
    exercise: EXERCISE_BY_ID.get(id),
    // Kept for older app versions: one point per session.
    points: sessions.filter((p) => p.e1rm > 0).map((p) => ({ date: p.date, e1rm: p.e1rm, topSet: p.topSet })),
    sessions: sessions.slice().reverse().slice(0, 40),
    records: {
      e1rm: bestSession && bestSession.e1rm > 0 ? { value: bestSession.e1rm, date: bestSession.date } : null,
      rm1: rec(heaviest(1)), rm5: rec(heaviest(5)), rm10: rec(heaviest(10)), bestSet: rec(bestVolume),
    },
  });
});

/** Hard sets per muscle for each of the last few weeks (Monday to Sunday). Main muscles count 1, helpers 0.5. */
r.get("/stats/volume", async (req, res) => {
  const date = dateParam(req.query.date);
  const weeks = Math.min(12, Math.max(1, Number(req.query.weeks) || 8));
  const monday = addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
  const from = addDays(monday, -7 * (weeks - 1));
  const list = await Workout.find({ user: me(req)._id, finishedAt: { $ne: null }, date: { $gte: from, $lte: date } }, { date: 1, "exercises.exerciseId": 1, "exercises.sets": 1 }).lean();
  const out = Array.from({ length: weeks }, (_, i) => {
    const start = addDays(from, i * 7), end = addDays(start, 6);
    const inWeek = list.filter((w) => w.date >= start && w.date <= end) as unknown as WorkoutLike[];
    return { start, muscles: setsByMuscle(inWeek) };
  });
  res.json({ weeks: out, target: { min: 10, max: 20 } });
});

// ---------- Per-exercise notes ----------
r.get("/exercise-notes", async (req, res) => {
  const notes = await ExerciseNote.find({ user: me(req)._id }).lean();
  res.json({ notes: Object.fromEntries(notes.map((n) => [n.exerciseId, n.text])) });
});

/** Saves a note for an exercise; an empty note deletes it. */
r.put("/exercise-notes/:exerciseId", async (req, res) => {
  const id = req.params.exerciseId;
  if (!EXERCISE_BY_ID.has(id)) throw new HttpError(404, "Unknown exercise");
  const { text } = parse(z.object({ text: z.string().trim().max(500) }), req.body);
  if (!text) await ExerciseNote.deleteOne({ user: me(req)._id, exerciseId: id });
  else await ExerciseNote.updateOne({ user: me(req)._id, exerciseId: id }, { text }, { upsert: true });
  res.json({ exerciseId: id, text });
});

/**
 * What the user did the last time they trained each exercise (working sets only), for "Last time: 60 kg × 8" hints.
 * ?ids=bench_press,squat  &exclude=<workout id being logged>
 */
r.get("/stats/last-sets", async (req, res) => {
  const ids = String(req.query.ids ?? "").split(",").map((s) => s.trim()).filter((id) => EXERCISE_BY_ID.has(id)).slice(0, 30);
  if (!ids.length) return res.json({ last: {} });
  const exclude = typeof req.query.exclude === "string" && /^[a-f0-9]{24}$/.test(req.query.exclude) ? req.query.exclude : null;
  // The latest workouts containing any of these exercises; 60 is plenty to find each one's most recent session.
  const recent = await Workout.find(
    { user: me(req)._id, finishedAt: { $ne: null }, "exercises.exerciseId": { $in: ids }, ...(exclude ? { _id: { $ne: exclude } } : {}) },
    { date: 1, "exercises.exerciseId": 1, "exercises.sets": 1 },
  ).sort({ date: -1, finishedAt: -1 }).limit(60).lean();

  const last: Record<string, { date: string; sets: Array<{ weight: number; reps: number; rir: number | null }> }> = {};
  for (const w of recent) for (const e of w.exercises) {
    if (!ids.includes(e.exerciseId) || last[e.exerciseId]) continue;
    const sets = workingSets(e.sets as SetLike[]);
    if (sets.length) last[e.exerciseId] = { date: w.date, sets: sets.map((s) => ({ weight: s.weight ?? 0, reps: s.reps ?? 0, rir: s.rir ?? null })) };
  }
  res.json({ last });
});

/** Exercises the user has logged, with current best e1RM. */
r.get("/stats/lifts", async (req, res) => {
  const list = await Workout.find({ user: me(req)._id, finishedAt: { $ne: null } }, { "exercises.exerciseId": 1, "exercises.sets": 1 }).lean();
  const best = new Map<string, { e1rm: number; sessions: number }>();
  for (const w of list) for (const e of w.exercises) {
    const b = bestE1rm(e.sets as SetLike[]);
    if (b <= 0) continue;
    const cur = best.get(e.exerciseId) ?? { e1rm: 0, sessions: 0 };
    best.set(e.exerciseId, { e1rm: Math.max(cur.e1rm, b), sessions: cur.sessions + 1 });
  }
  res.json({ lifts: [...best].map(([id, v]) => ({ exerciseId: id, name: EXERCISE_BY_ID.get(id)?.name ?? id, ...v })).sort((a, b) => b.sessions - a.sessions) });
});

export default r;
