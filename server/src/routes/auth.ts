import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { PROGRAM_BY_ID } from "../data/programs";
import { auth, dateSchema, HttpError, me, parse, signToken } from "../http";
import { User, WeightLog, type UserDoc } from "../models";
import { dateParam } from "../services/dates";
import { targetsFor } from "../services/snapshot";

const r = Router();

const publicUser = (u: UserDoc) => ({ id: String(u._id), name: u.name, email: u.email, onboarded: u.onboarded, profile: u.profile });

r.post("/auth/register", async (req, res) => {
  const body = parse(z.object({ name: z.string().trim().min(1).max(60), email: z.email(), password: z.string().min(8, "at least 8 characters").max(200) }), req.body);
  if (await User.exists({ email: body.email.toLowerCase() })) throw new HttpError(409, "An account with this email already exists");
  const user = await User.create({ name: body.name, email: body.email, passwordHash: await bcrypt.hash(body.password, 10) });
  res.status(201).json({ token: signToken(String(user._id)), user: publicUser(user.toObject() as UserDoc) });
});

r.post("/auth/login", async (req, res) => {
  const body = parse(z.object({ email: z.email(), password: z.string().min(1) }), req.body);
  const user = await User.findOne({ email: body.email.toLowerCase() }).lean<UserDoc>();
  if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) throw new HttpError(401, "Wrong email or password");
  res.json({ token: signToken(String(user._id)), user: publicUser(user) });
});

r.get("/me", auth, (req, res) => {
  res.json({ user: publicUser(me(req)) });
});

const profileSchema = z.object({
  date: dateSchema,
  sex: z.enum(["male", "female"]),
  birthYear: z.number().int().min(1930).max(new Date().getFullYear() - 13),
  heightCm: z.number().min(120).max(230),
  weightKg: z.number().min(30).max(250),
  goal: z.enum(["cut", "maintain", "bulk"]),
  activityLevel: z.enum(["sedentary", "light", "moderate", "very"]),
  experience: z.enum(["beginner", "intermediate", "advanced"]),
  diet: z.enum(["veg", "eggetarian", "nonveg", "jain"]),
  trainingDaysPerWeek: z.number().int().min(2).max(7),
  programId: z.string().refine((id) => PROGRAM_BY_ID.has(id), "unknown program"),
  stepGoal: z.number().int().min(1000).max(40000).optional(),
  sleepGoalHours: z.number().min(5).max(11).optional(),
});

/** Onboarding and profile edits. Also records the entered weight for today. */
r.put("/profile", auth, async (req, res) => {
  const { date, ...profile } = parse(profileSchema, req.body);
  const user = me(req);
  const merged = { ...(user.profile ?? {}), ...profile };
  const updated = await User.findByIdAndUpdate(user._id, { profile: merged, onboarded: true }, { new: true }).lean<UserDoc>();
  await WeightLog.updateOne({ user: user._id, date }, { kg: profile.weightKg }, { upsert: true });
  res.json({ user: publicUser(updated!) });
});

r.get("/targets", auth, async (req, res) => {
  const { targets, adaptive } = await targetsFor(me(req), dateParam(req.query.date));
  res.json({ targets, adaptive });
});

export default r;
