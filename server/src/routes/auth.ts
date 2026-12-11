import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { PROGRAM_BY_ID } from "../data/programs";
import { auth, dateSchema, HttpError, isAdmin, me, parse, signToken } from "../http";
import { CardioLog, CoachMessage, Connection, TrainerNote, CoachUse, ExerciseNote, Food, FoodLog, FoodReport, Measurement, PhotoScan, Recipe, RecoveryLog, Routine, SavedMeal, StepLog, User, WaterLog, WeeklyReview, WeightLog, Workout, type UserDoc } from "../models";
import { dateParam } from "../services/dates";
import { config } from "../config";
import { emailConfigured, sendEmail } from "../services/email";
import { targetsFor } from "../services/snapshot";

const r = Router();

const publicUser = (u: UserDoc) => ({
  id: String(u._id), name: u.name, email: u.email, onboarded: u.onboarded, profile: u.profile,
  disclaimerAccepted: Boolean(u.disclaimerAcceptedAt), aiConsent: Boolean(u.aiConsentAt), photoConsent: Boolean(u.photoConsentAt),
  favoriteExercises: u.favoriteExercises ?? [],
  tourSeen: Boolean(u.tourSeenAt),
  isTrainer: Boolean(u.isTrainer),
  fasting: u.fasting?.kind ? { kind: u.fasting.kind, until: u.fasting.until } : null,
  isAdmin: isAdmin(u),
});

// Slow down password guessing and email spam. Counted per IP address.
const limited = (windowMinutes: number, limit: number) => rateLimit({
  windowMs: windowMinutes * 60_000, limit, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Too many attempts. Please wait a few minutes and try again." },
});
const loginLimit = limited(15, 20);
const emailLimit = limited(60, 5);

const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
const SENDS_PER_HOUR = 5;
const codeSchema = z.string().regex(/^\d{6}$/, "enter the 6-digit code");
const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
// In development without an email service, tell the app where the code went instead of pretending it was emailed.
const devNotice = () => (!emailConfigured() && !config.isProd
  ? "Email isn't set up on this server yet, so the code was printed in the server terminal (where you ran npm run dev) instead of emailed."
  : undefined);

/** Emails a verification code (at most one a minute, five an hour per account). Call only after the password was checked. */
async function askToVerify(user: UserDoc) {
  const now = Date.now();
  const v = user.verify;
  const waiting = (notice: string, sent: boolean) => ({ needsVerification: true as const, sent, notice });
  if (v?.codeHash && v.sentAt && now - v.sentAt.getTime() < RESEND_SECONDS * 1000) {
    return waiting("We just sent you a code. Wait a minute before asking for another.", true);
  }
  const sameHour = !!v?.windowStart && now - v.windowStart.getTime() < 3_600_000;
  const sends = sameHour ? (v?.sends ?? 0) : 0;
  if (sends >= SENDS_PER_HOUR) return waiting("Too many codes requested. Use the latest one, or try again in an hour.", false);

  const code = newCode();
  await User.updateOne({ _id: user._id }, { verify: {
    codeHash: await bcrypt.hash(code, 10), expiresAt: new Date(now + CODE_MINUTES * 60_000), attempts: 0,
    sentAt: new Date(now), windowStart: sameHour ? v!.windowStart : new Date(now), sends: sends + 1,
  } });
  try {
    await sendEmail(user.email, "Your LiftIQ verification code",
      `Hi ${user.name},\n\nYour LiftIQ verification code is ${code}. It expires in ${CODE_MINUTES} minutes.\n\nIf you didn't create a LiftIQ account, you can ignore this email.`);
  } catch (e) {
    console.error("[auth] verification email failed:", (e as Error).message);
    await User.updateOne({ _id: user._id }, { $unset: { "verify.codeHash": 1, "verify.sentAt": 1 } });
    return waiting("Couldn't send the email. Please try again later.", false);
  }
  return { needsVerification: true as const, sent: true, notice: devNotice() };
}

/** Says plainly when an email has no account. This lets someone test emails, so the routes using it are rate limited. */
const notRegistered = () => new HttpError(404, "No LiftIQ account uses this email. Check the spelling or create an account.");

const password = z.string().min(8, "at least 8 characters").max(200);

const LOCK_AFTER = 10;
const LOCK_MINUTES = 15;

/**
 * Checks a password, locking password logins for 15 minutes after 10 wrong tries in a row on the same account.
 * This is per account, so guessing from many IP addresses doesn't get around the per-IP rate limits.
 * Resetting the password by email still works while locked, so the owner is never stuck.
 * `status`: 401 on login; 403 when already logged in (the app treats 401 as "logged out").
 */
async function checkPassword(user: UserDoc, attempt: string, status: 401 | 403, wrong = "Wrong password") {
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const minutes = Math.max(1, Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000));
    throw new HttpError(429, `Too many wrong passwords. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}, or reset your password.`);
  }
  if (await bcrypt.compare(attempt, user.passwordHash)) {
    if (user.loginFails || user.lockedUntil) await User.updateOne({ _id: user._id }, { $set: { loginFails: 0 }, $unset: { lockedUntil: 1 } });
    return;
  }
  // Counted atomically, so parallel guesses can't slip past the limit.
  const after = await User.findOneAndUpdate({ _id: user._id }, { $inc: { loginFails: 1 } }, { returnDocument: "after" }).lean<UserDoc>();
  if ((after?.loginFails ?? 0) >= LOCK_AFTER) {
    await User.updateOne({ _id: user._id }, { $set: { loginFails: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } });
    throw new HttpError(429, `Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes, or reset your password.`);
  }
  throw new HttpError(status, wrong);
}

r.post("/auth/register", limited(60, 10), async (req, res) => {
  const body = parse(z.object({ name: z.string().trim().min(1).max(60), email: z.email(), password }), req.body);
  if (await User.exists({ email: body.email.toLowerCase() })) throw new HttpError(409, "An account with this email already exists. Log in instead.");
  const user = await User.create({ name: body.name, email: body.email, passwordHash: await bcrypt.hash(body.password, 10) });
  res.status(201).json(await askToVerify(user.toObject() as UserDoc));
});

r.post("/auth/login", loginLimit, async (req, res) => {
  const body = parse(z.object({ email: z.email(), password: z.string().min(1) }), req.body);
  const user = await User.findOne({ email: body.email.toLowerCase() }).lean<UserDoc>();
  if (!user) throw notRegistered();
  await checkPassword(user, body.password, 401);
  if (!user.emailVerifiedAt) return res.json(await askToVerify(user));
  res.json({ token: signToken(user), user: publicUser(user) });
});

/** Confirms the emailed code and logs in. Needs the password too, so the code alone can't open an account. */
r.post("/auth/verify", loginLimit, async (req, res) => {
  const body = parse(z.object({ email: z.email(), password: z.string().min(1), code: codeSchema }), req.body);
  const user = await User.findOne({ email: body.email.toLowerCase() }).lean<UserDoc>();
  if (!user) throw new HttpError(401, "Wrong email or password");
  await checkPassword(user, body.password, 401, "Wrong email or password");
  const invalid = new HttpError(400, "That code is wrong or has expired. Request a new one.");
  if (!user.emailVerifiedAt) {
    // Count the guess before checking it, so parallel guesses can't exceed the limit.
    const pending = await User.findOneAndUpdate(
      { _id: user._id, "verify.codeHash": { $exists: true }, "verify.expiresAt": { $gt: new Date() }, "verify.attempts": { $lt: MAX_ATTEMPTS } },
      { $inc: { "verify.attempts": 1 } }, { returnDocument: "after" },
    ).lean<UserDoc>();
    if (!pending?.verify?.codeHash || !(await bcrypt.compare(body.code, pending.verify.codeHash))) throw invalid;
    await User.updateOne({ _id: user._id }, { $set: { emailVerifiedAt: new Date() }, $unset: { verify: 1 } });
  }
  res.json({ token: signToken(user), user: publicUser(user) });
});

// ---------- Password reset (6-digit code by email) ----------
r.post("/auth/forgot", emailLimit, async (req, res) => {
  const { email } = parse(z.object({ email: z.email() }), req.body);
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) throw notRegistered();
  const code = newCode();
  user.reset = { codeHash: await bcrypt.hash(code, 10), expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000), attempts: 0 };
  await user.save();
  try {
    await sendEmail(user.email, "Your LiftIQ password reset code",
      `Hi ${user.name},\n\nYour LiftIQ password reset code is ${code}. It expires in ${CODE_MINUTES} minutes.\n\nIf you didn't ask for this, you can ignore this email.`);
  } catch (e) {
    console.error("[auth] reset email failed:", (e as Error).message);
    throw new HttpError(502, "Couldn't send the email. Please try again later.");
  }
  res.json({ ok: true, devNotice: devNotice() });
});

r.post("/auth/reset", loginLimit, async (req, res) => {
  const body = parse(z.object({ email: z.email(), code: codeSchema, password }), req.body);
  const invalid = new HttpError(400, "That code is wrong or has expired. Request a new one.");
  // Count the guess before checking it, so parallel guesses can't exceed the limit.
  const user = await User.findOneAndUpdate(
    { email: body.email.toLowerCase(), "reset.codeHash": { $exists: true }, "reset.expiresAt": { $gt: new Date() }, "reset.attempts": { $lt: MAX_ATTEMPTS } },
    { $inc: { "reset.attempts": 1 } }, { returnDocument: "after" },
  );
  if (!user?.reset?.codeHash || !(await bcrypt.compare(body.code, user.reset.codeHash))) throw invalid;
  user.passwordHash = await bcrypt.hash(body.password, 10);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1; // logs out every other device
  user.reset = undefined;
  user.loginFails = 0; // the emailed code proved they own the account, so lift any lock
  user.lockedUntil = undefined;
  user.emailVerifiedAt ??= new Date(); // the emailed code proved they own the address
  user.verify = undefined;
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
  await checkPassword(user, body.password, 403);
  const mine = { user: user._id };
  await Promise.all([
    FoodLog.deleteMany(mine), Workout.deleteMany(mine), WeightLog.deleteMany(mine),
    StepLog.deleteMany(mine), RecoveryLog.deleteMany(mine), CoachMessage.deleteMany(mine), CoachUse.deleteMany(mine), PhotoScan.deleteMany(mine),
    Routine.deleteMany(mine), WaterLog.deleteMany(mine), SavedMeal.deleteMany(mine), Recipe.deleteMany(mine),
    ExerciseNote.deleteMany(mine), Measurement.deleteMany(mine), CardioLog.deleteMany(mine), FoodReport.deleteMany(mine), WeeklyReview.deleteMany(mine),
    Connection.deleteMany({ $or: [{ a: user._id }, { b: user._id }] }), TrainerNote.deleteMany({ $or: [{ trainer: user._id }, { client: user._id }] }),
  ]);
  // Private foods are deleted. Barcode products stay for other users, with no link back to this account.
  // Order matters: unlinking first would hide private foods from the delete.
  await Food.deleteMany({ source: "user", createdBy: user._id, barcode: { $exists: false } });
  await Food.updateMany({ createdBy: user._id }, { $unset: { createdBy: 1 } });
  await User.deleteOne({ _id: user._id });
  res.json({ ok: true });
});

/** Changes the password while logged in. Logs out every other device; this one gets a fresh token. */
r.put("/me/password", auth, loginLimit, async (req, res) => {
  const body = parse(z.object({ current: z.string().min(1), next: password }), req.body);
  const user = me(req);
  await checkPassword(user, body.current, 403, "Your current password is wrong");
  if (body.current === body.next) throw new HttpError(400, "Choose a password different from your current one");
  const updated = await User.findByIdAndUpdate(user._id, {
    $set: { passwordHash: await bcrypt.hash(body.next, 10) }, $inc: { tokenVersion: 1 },
  }, { returnDocument: "after" }).lean<UserDoc>();
  res.json({ token: signToken(updated!), user: publicUser(updated!) });
});

/** Ends every session, including this one (e.g. a lost phone). */
r.post("/me/logout-all", auth, async (req, res) => {
  await User.updateOne({ _id: me(req)._id }, { $inc: { tokenVersion: 1 } });
  res.json({ ok: true });
});

/** Marks the first-run app tour as seen (or unseen, to show it again). */
r.put("/me/tour", auth, async (req, res) => {
  const { seen } = parse(z.object({ seen: z.boolean() }), req.body);
  const updated = await User.findByIdAndUpdate(me(req)._id, seen ? { tourSeenAt: new Date() } : { $unset: { tourSeenAt: 1 } }, { returnDocument: "after" }).lean<UserDoc>();
  res.json({ user: publicUser(updated!) });
});

/** Starts or ends a fast. The plan and the coach adapt while it lasts. */
r.put("/me/fasting", auth, async (req, res) => {
  const body = parse(z.object({
    kind: z.enum(["navratri", "ekadashi", "ramzan", "jain", "other"]).nullable(),
    until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }), req.body);
  const updated = await User.findByIdAndUpdate(me(req)._id,
    body.kind && body.until ? { fasting: { kind: body.kind, until: body.until } } : { $unset: { fasting: 1 } },
    { returnDocument: "after" }).lean<UserDoc>();
  res.json({ user: publicUser(updated!) });
});

/** Records consent before the coach sends the user's data to the AI provider. */
r.put("/me/ai-consent", auth, async (req, res) => {
  const { consent } = parse(z.object({ consent: z.boolean() }), req.body);
  const updated = await User.findByIdAndUpdate(me(req)._id, consent ? { aiConsentAt: new Date() } : { $unset: { aiConsentAt: 1 } }, { returnDocument: "after" }).lean<UserDoc>();
  res.json({ user: publicUser(updated!) });
});

/** Records consent before food photos are sent to the photo-recognition provider. */
r.put("/me/photo-consent", auth, async (req, res) => {
  const { consent } = parse(z.object({ consent: z.boolean() }), req.body);
  const updated = await User.findByIdAndUpdate(me(req)._id, consent ? { photoConsentAt: new Date() } : { $unset: { photoConsentAt: 1 } }, { returnDocument: "after" }).lean<UserDoc>();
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
  const updated = await User.findByIdAndUpdate(user._id, update, { returnDocument: "after" }).lean<UserDoc>();
  await WeightLog.updateOne({ user: user._id, date }, { kg: profile.weightKg }, { upsert: true });
  res.json({ user: publicUser(updated!) });
});

r.get("/targets", auth, async (req, res) => {
  const { targets, adaptive } = await targetsFor(me(req), dateParam(req.query.date));
  res.json({ targets, adaptive });
});

export default r;
