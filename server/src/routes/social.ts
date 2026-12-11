import { randomInt } from "node:crypto";
import { Router, type Request } from "express";
import { rateLimit } from "express-rate-limit";
import type { Types } from "mongoose";
import { z } from "zod";
import { EXERCISE_BY_ID } from "../data/exercises";
import { auth, HttpError, me, parse } from "../http";
import { Connection, FoodLog, TrainerNote, User, Workout, type UserDoc } from "../models";
import { addDays, dateParam, mondayOf, streakEnding } from "../services/dates";
import { buildSnapshot } from "../services/snapshot";

/**
 * Friends (weekly totals only) and trainers (detailed logs, with the client's agreement).
 * People connect by entering each other's invite code.
 */
const r = Router();
r.use(auth);

// Codes are 8 characters from 31 letters and digits (~850 billion codes), and guesses are rate limited.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const codeLimit = rateLimit({
  windowMs: 15 * 60_000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Too many codes tried. Please wait a few minutes." },
});
const codeSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{8}$/, "Codes are 8 letters and numbers");

async function inviteCodeOf(user: UserDoc): Promise<string> {
  if (user.inviteCode) return user.inviteCode;
  for (let i = 0; i < 5; i++) {
    const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    try {
      const updated = await User.findOneAndUpdate({ _id: user._id, inviteCode: { $exists: false } }, { inviteCode: code }, { returnDocument: "after" }).lean<UserDoc>();
      if (updated?.inviteCode) return updated.inviteCode;
      const again = await User.findById(user._id, { inviteCode: 1 }).lean<UserDoc>();
      if (again?.inviteCode) return again.inviteCode; // made by a parallel request
    } catch { /* code taken: try another */ }
  }
  throw new HttpError(500, "Couldn't make an invite code. Please try again.");
}

async function userByCode(code: string, self: UserDoc) {
  const other = await User.findOne({ inviteCode: code }).lean<UserDoc>();
  if (!other) throw new HttpError(404, "No one has that code. Check it and try again.");
  if (String(other._id) === String(self._id)) throw new HttpError(400, "That's your own code.");
  return other;
}

/** This week's totals for one person: what friends can see. */
async function weekTotals(user: Types.ObjectId, today: string) {
  const monday = mondayOf(today);
  const [workouts, foodDays] = await Promise.all([
    Workout.find({ user, date: { $gte: monday, $lte: today }, finishedAt: { $ne: null } }, { "exercises.sets": 1 }).lean(),
    FoodLog.distinct("date", { user, date: { $gte: addDays(today, -400), $lte: today } }),
  ]);
  return {
    workouts: workouts.length,
    sets: workouts.reduce((n, w) => n + w.exercises.reduce((m, e) => m + e.sets.filter((s) => s.done && !s.warmup).length, 0), 0),
    streak: streakEnding(new Set(foodDays as string[]), today),
  };
}

const firstName = (name: string) => name.trim().split(/\s+/)[0];

// ---------- Overview ----------
r.get("/social", async (req, res) => {
  const user = me(req);
  const today = dateParam(req.query.date);
  const [code, links, notes] = await Promise.all([
    inviteCodeOf(user),
    Connection.find({ $or: [{ a: user._id }, { b: user._id }] }).lean(),
    TrainerNote.find({ client: user._id }).sort({ createdAt: -1 }).limit(5).lean(),
  ]);
  const friendIds = links.filter((l) => l.kind === "friend").map((l) => (String(l.a) === String(user._id) ? l.b : l.a));
  const trainerLink = links.find((l) => l.kind === "trainer" && String(l.b) === String(user._id));
  const clientCount = links.filter((l) => l.kind === "trainer" && String(l.a) === String(user._id)).length;
  const people = await User.find({ _id: { $in: [...friendIds, ...(trainerLink ? [trainerLink.a] : [])] } }, { name: 1 }).lean();
  const nameOf = (id: Types.ObjectId) => people.find((p) => String(p._id) === String(id))?.name ?? "Someone";

  // Leaderboard: me and my friends, this week.
  const board = await Promise.all([user._id, ...friendIds].map(async (id) => ({
    id: String(id), name: String(id) === String(user._id) ? "You" : firstName(nameOf(id)), me: String(id) === String(user._id),
    ...(await weekTotals(id, today)),
  })));
  board.sort((x, y) => y.workouts - x.workouts || y.sets - x.sets || y.streak - x.streak);

  res.json({
    code,
    isTrainer: Boolean(user.isTrainer),
    clientCount,
    leaderboard: board,
    trainer: trainerLink ? { id: String(trainerLink.a), name: nameOf(trainerLink.a) } : null,
    notes: notes.map((n) => ({ id: String(n._id), text: n.text, at: n.createdAt, read: Boolean(n.readAt) })),
  });
});

// ---------- Friends ----------
r.post("/social/friends", codeLimit, async (req, res) => {
  const { code } = parse(z.object({ code: codeSchema }), req.body);
  const user = me(req);
  const other = await userByCode(code, user);
  const [a, b] = [user._id, other._id].sort((x, y) => String(x).localeCompare(String(y)));
  await Connection.updateOne({ kind: "friend", a, b }, { $setOnInsert: { kind: "friend", a, b } }, { upsert: true });
  res.status(201).json({ friend: { id: String(other._id), name: firstName(other.name) } });
});

r.delete("/social/friends/:id", async (req, res) => {
  const id = z.string().regex(/^[a-f0-9]{24}$/).parse(req.params.id);
  const mine = me(req)._id;
  await Connection.deleteOne({ kind: "friend", $or: [{ a: mine, b: id }, { a: id, b: mine }] });
  res.json({ ok: true });
});

// ---------- Client side of trainer mode ----------
r.post("/social/trainer", codeLimit, async (req, res) => {
  const { code } = parse(z.object({ code: codeSchema, agree: z.literal(true) }), req.body);
  const user = me(req);
  const trainer = await userByCode(code, user);
  if (!trainer.isTrainer) throw new HttpError(400, "That person hasn't turned on trainer mode. Ask them to, or add them as a friend instead.");
  // One trainer at a time: joining a new one replaces the old.
  await Connection.deleteMany({ kind: "trainer", b: user._id });
  await Connection.create({ kind: "trainer", a: trainer._id, b: user._id });
  res.status(201).json({ trainer: { id: String(trainer._id), name: trainer.name } });
});

r.delete("/social/trainer", async (req, res) => {
  await Connection.deleteMany({ kind: "trainer", b: me(req)._id });
  res.json({ ok: true });
});

r.put("/social/notes/read", async (req, res) => {
  await TrainerNote.updateMany({ client: me(req)._id, readAt: { $exists: false } }, { readAt: new Date() });
  res.json({ ok: true });
});

// ---------- Trainer side ----------
r.put("/me/trainer", async (req, res) => {
  const { on } = parse(z.object({ on: z.boolean() }), req.body);
  const user = me(req);
  await User.updateOne({ _id: user._id }, on ? { isTrainer: true } : { $unset: { isTrainer: 1 } });
  // Turning trainer mode off ends every client link.
  if (!on) await Connection.deleteMany({ kind: "trainer", a: user._id });
  res.json({ ok: true, isTrainer: on });
});

async function clientOf(req: Request) {
  const id = z.string().regex(/^[a-f0-9]{24}$/).parse(req.params.id);
  const link = await Connection.exists({ kind: "trainer", a: me(req)._id, b: id });
  if (!link) throw new HttpError(404, "Not one of your clients");
  const client = await User.findById(id).lean<UserDoc>();
  if (!client) throw new HttpError(404, "Not one of your clients");
  return client;
}

r.get("/trainer/clients", async (req, res) => {
  const user = me(req);
  if (!user.isTrainer) throw new HttpError(403, "Turn on trainer mode first");
  const today = dateParam(req.query.date);
  const links = await Connection.find({ kind: "trainer", a: user._id }).lean();
  const clients = await User.find({ _id: { $in: links.map((l) => l.b) } }).lean<UserDoc[]>();
  const rows = await Promise.all(clients.map(async (c) => {
    const s = await buildSnapshot(c, today);
    return {
      id: String(c._id), name: c.name, goal: c.profile?.goal ?? null,
      readiness: s.readiness.score, band: s.readiness.band,
      workoutsLast14: s.training.workoutsLast14,
      protein7: s.nutrition7.average?.protein ?? null, proteinTarget: s.targets.protein,
      loggedDays7: s.nutrition7.loggedDays,
      weeklyRate: s.weight.weeklyRate,
    };
  }));
  rows.sort((x, y) => x.readiness - y.readiness); // who needs attention first
  res.json({ clients: rows });
});

r.get("/trainer/clients/:id", async (req, res) => {
  const client = await clientOf(req);
  const today = dateParam(req.query.date);
  const [s, workouts, notes] = await Promise.all([
    buildSnapshot(client, today),
    Workout.find({ user: client._id, finishedAt: { $ne: null } }).sort({ date: -1 }).limit(8).lean(),
    TrainerNote.find({ trainer: me(req)._id, client: client._id }).sort({ createdAt: -1 }).limit(10).lean(),
  ]);
  res.json({
    client: { id: String(client._id), name: client.name, goal: client.profile?.goal ?? null, diet: client.profile?.diet ?? null },
    readiness: s.readiness, targets: s.targets, today: s.today, nutrition7: s.nutrition7, weight: s.weight, sleep: s.sleep, steps: s.steps,
    training: s.training,
    workouts: workouts.map((w) => ({
      date: w.date, dayName: w.dayName,
      exercises: w.exercises.map((e) => ({
        name: EXERCISE_BY_ID.get(e.exerciseId)?.name ?? e.exerciseId,
        sets: e.sets.filter((x) => x.done && !x.warmup).map((x) => `${x.weight}×${x.reps}`),
      })),
    })),
    notes: notes.map((n) => ({ id: String(n._id), text: n.text, at: n.createdAt, read: Boolean(n.readAt) })),
  });
});

r.post("/trainer/clients/:id/notes", async (req, res) => {
  const client = await clientOf(req);
  const { text } = parse(z.object({ text: z.string().trim().min(1).max(1000) }), req.body);
  const note = await TrainerNote.create({ trainer: me(req)._id, client: client._id, text });
  res.status(201).json({ note: { id: String(note._id), text: note.text, at: note.createdAt, read: false } });
});

r.delete("/trainer/clients/:id", async (req, res) => {
  const client = await clientOf(req);
  await Connection.deleteOne({ kind: "trainer", a: me(req)._id, b: client._id });
  res.json({ ok: true });
});

export default r;
