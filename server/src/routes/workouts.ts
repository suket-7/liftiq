import { Router } from "express";
import { z } from "zod";
import { EXERCISE_BY_ID, EXERCISES } from "../data/exercises";
import { PROGRAMS } from "../data/programs";
import { auth, dateSchema, HttpError, me, parse } from "../http";
import { Workout } from "../models";
import { dateParam } from "../services/dates";
import { nextWorkout, readinessFor, targetsFor } from "../services/snapshot";
import { bestE1rm, e1rm, workingSets, type SetLike } from "../services/training";

const r = Router();
r.use(auth);

r.get("/exercises", (_req, res) => res.json({ exercises: EXERCISES }));
r.get("/programs", (_req, res) => res.json({ programs: PROGRAMS }));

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
const exerciseSchema = z.object({
  exerciseId: z.string().refine((id) => EXERCISE_BY_ID.has(id), "unknown exercise"),
  repMin: z.number().int().optional(),
  repMax: z.number().int().optional(),
  sets: z.array(setSchema).max(20),
});

/** Start a workout: from the planned session (fromPlan) or empty. */
r.post("/workouts", async (req, res) => {
  const body = parse(z.object({ date: dateSchema, fromPlan: z.boolean().default(true) }), req.body);
  const user = me(req);
  const open = await Workout.findOne({ user: user._id, finishedAt: null }).lean();
  if (open) return res.json({ workout: open, resumed: true });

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
  const points = list.map((w) => {
    const sets = workingSets(w.exercises.find((e) => e.exerciseId === id)!.sets as SetLike[]);
    const best = sets.reduce((b, s) => (e1rm(s.weight ?? 0, s.reps ?? 0, s.rir) > e1rm(b.weight ?? 0, b.reps ?? 0, b.rir) ? s : b), sets[0] ?? {});
    return { date: w.date, e1rm: bestE1rm(sets), topSet: best ? { weight: best.weight, reps: best.reps, rir: best.rir } : null };
  }).filter((p) => p.e1rm > 0);
  res.json({ exercise: EXERCISE_BY_ID.get(id), points });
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
