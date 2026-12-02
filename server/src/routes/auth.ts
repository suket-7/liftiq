import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { PROGRAM_BY_ID } from "../data/programs";
import { auth, dateSchema, HttpError, me, parse, signToken } from "../http";
import { CoachMessage, CoachUse, Food, FoodLog, PhotoScan, RecoveryLog, StepLog, User, WeightLog, Workout, type UserDoc } from "../models";
import { dateParam } from "../services/dates";
import { config } from "../config";
import { emailConfigured, sendEmail } from "../services/email";
import { targetsFor } from "../services/snapshot";

const r = Router();

const publicUser = (u: UserDoc) => ({
  id: String(u._id), name: u.name, email: u.email, onboarded: u.onboarded, profile: u.profile,
  disclaimerAccepted: Boolean(u.disclaimerAcceptedAt), aiConsent: Boolean(u.aiConsentAt), photoConsent: Boolean(u.photoConsentAt),
});

// Slow down password guessing and email spam. Counted per IP address.
const limited = (windowMinutes: number, limit: number) => rateLimit({
  windowMs: windowMinutes * 60_000, limit, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Too many attempts. Please wait a few minutes and try again." },
});
const loginLimit = limited(15, 20);
const emailLimit = limited(60, 5);

const password = z.string().min(8, "at least 8 characters").max(200);

r.post("/auth/register", limited(60, 10), async (req, res) => {
  const body = parse(z.object({ name: z.string().trim().min(1).max(60), email: z.email(), password }), req.body);
  if (await User.exists({ email: body.email.toLowerCase() })) throw new HttpError(409, "An account with this email already exists");
  const user = await User.create({ name: body.name, email: body.email, passwordHash: await bcrypt.hash(body.password, 10) });
  res.status(201).json({ token: signToken(user), user: publicUser(user.toObject() as UserDoc) });
});

r.post("/auth/login", loginLimit, async (req, res) => {
  const body = parse(z.object({ email: z.email(), password: z.string().min(1) }), req.body);
  const user = await User.findOne({ email: body.email.toLowerCase() }).lean<UserDoc>();
  if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) throw new HttpError(401, "Wrong email or password");
  res.json({ token: signToken(user), user: publicUser(user) });
});

// ---------- Password reset (6-digit code by email) ----------
const RESET_MINUTES = 15;
const RESET_MAX_ATTEMPTS = 5;

r.post("/auth/forgot", emailLimit, async (req, res) => {
  const { email } = parse(z.object({ email: z.email() }), req.body);
  const user = await User.findOne({ email: email.toLowerCase() });
  // Same response whether or not the account exists, so this can't be used to find registered emails.
  if (user) {
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    user.reset = { codeHash: await bcrypt.hash(code, 10), expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000), attempts: 0 };
    await user.save();
    try {
      await sendEmail(user.email, "Your LiftIQ password reset code",
        `Hi ${user.name},\n\nYour LiftIQ password reset code is ${code}. It expires in ${RESET_MINUTES} minutes.\n\nIf you didn't ask for this, you can ignore this email.`);
    } catch (e) {
      console.error("[auth] reset email failed:", (e as Error).message);
      throw new HttpError(502, "Couldn't send the email. Please try again later.");
    }
  }
  // In development without an email service, tell the app where the code went instead of pretending it was emailed.
  if (!emailConfigured() && !config.isProd) {
    return res.json({ ok: true, devNotice: "Email isn't set up on this server yet, so the code was printed in the server terminal (where you ran npm run dev) instead of emailed." });
  }
  res.json({ ok: true });
});

r.post("/auth/reset", loginLimit, async (req, res) => {
  const body = parse(z.object({ email: z.email(), code: z.string().regex(/^\d{6}$/, "enter the 6-digit code"), password }), req.body);
  const user = await User.findOne({ email: body.email.toLowerCase() });
  const invalid = new HttpError(400, "That code is wrong or has expired. Request a new one.");
  if (!user?.reset?.codeHash || !user.reset.expiresAt || user.reset.expiresAt < new Date()) throw invalid;
  if ((user.reset.attempts ?? 0) >= RESET_MAX_ATTEMPTS) throw invalid;
  if (!(await bcrypt.compare(body.code, user.reset.codeHash))) {
    user.reset.attempts = (user.reset.attempts ?? 0) + 1;
    await user.save();
    throw invalid;
  }
  user.passwordHash = await bcrypt.hash(body.password, 10);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1; // logs out every other device
  user.reset = undefined;
  await user.save();
  const fresh = user.toObject() as UserDoc;
  res.json({ token: signToken(fresh), user: publicUser(fresh) });
});

// ---------- Account ----------
r.get("/me", auth, (req, res) => {
  res.json({ user: publicUser(me(req)) });
});

/** Permanently deletes the account and everything it logged (required by the App Store and Play Store). */
r.delete("/me", auth, async (req, res) => {
  const body = parse(z.object({ password: z.string().min(1) }), req.body);
  const user = me(req);
  if (!(await bcrypt.compare(body.password, user.passwordHash))) throw new HttpError(403, "Wrong password"); // not 401: the app logs out on 401
  const mine = { user: user._id };
  await Promise.all([
    FoodLog.deleteMany(mine), Workout.deleteMany(mine), WeightLog.deleteMany(mine),
    StepLog.deleteMany(mine), RecoveryLog.deleteMany(mine), CoachMessage.deleteMany(mine), CoachUse.deleteMany(mine), PhotoScan.deleteMany(mine),
  ]);
  // Private foods are deleted. Barcode products stay for other users, with no link back to this account.
  // Order matters: unlinking first would hide private foods from the delete.
  await Food.deleteMany({ source: "user", createdBy: user._id, barcode: { $exists: false } });
  await Food.updateMany({ createdBy: user._id }, { $unset: { createdBy: 1 } });
  await User.deleteOne({ _id: user._id });
  res.json({ ok: true });
});

/** Records consent before the coach sends the user's data to the AI provider. */
r.put("/me/ai-consent", auth, async (req, res) => {
  const { consent } = parse(z.object({ consent: z.boolean() }), req.body);
  const updated = await User.findByIdAndUpdate(me(req)._id, consent ? { aiConsentAt: new Date() } : { $unset: { aiConsentAt: 1 } }, { new: true }).lean<UserDoc>();
  res.json({ user: publicUser(updated!) });
});

/** Records consent before food photos are sent to the photo-recognition provider. */
r.put("/me/photo-consent", auth, async (req, res) => {
  const { consent } = parse(z.object({ consent: z.boolean() }), req.body);
  const updated = await User.findByIdAndUpdate(me(req)._id, consent ? { photoConsentAt: new Date() } : { $unset: { photoConsentAt: 1 } }, { new: true }).lean<UserDoc>();
  res.json({ user: publicUser(updated!) });
});

const profileSchema = z.object({
  date: dateSchema,
  sex: z.enum(["male", "female"]),
  birthYear: z.number().int().min(1930).refine((y) => y <= new Date().getFullYear() - 18, "LiftIQ is for adults aged 18 and over"),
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
  acceptDisclaimer: z.literal(true).optional(),
});

/** Onboarding and profile edits. Also records the entered weight for today. */
r.put("/profile", auth, async (req, res) => {
  const { date, acceptDisclaimer, ...profile } = parse(profileSchema, req.body);
  const user = me(req);
  if (!user.disclaimerAcceptedAt && !acceptDisclaimer) throw new HttpError(400, "Please read and accept the health notice to continue");
  const merged = { ...(user.profile ?? {}), ...profile };
  const update = { profile: merged, onboarded: true, ...(user.disclaimerAcceptedAt ? {} : { disclaimerAcceptedAt: new Date() }) };
  const updated = await User.findByIdAndUpdate(user._id, update, { new: true }).lean<UserDoc>();
  await WeightLog.updateOne({ user: user._id, date }, { kg: profile.weightKg }, { upsert: true });
  res.json({ user: publicUser(updated!) });
});

r.get("/targets", auth, async (req, res) => {
  const { targets, adaptive } = await targetsFor(me(req), dateParam(req.query.date));
  res.json({ targets, adaptive });
});

export default r;
