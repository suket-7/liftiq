import { Router, type Request } from "express";
import type { Types } from "mongoose";
import { z } from "zod";
import { auth, dateSchema, HttpError, me, parse } from "../http";
import { ACTIVITIES, ACTIVITY_BY_ID, cardioKcal } from "../data/activities";
import { CardioLog, Food, FoodLog, Measurement, NUTRIENT_KEYS, Recipe, RecoveryLog, SavedMeal, StepLog, User, WaterLog, WeightLog, Workout, type Nutrients, type UserDoc } from "../models";
import { addDays, dateParam } from "../services/dates";
import { scaleNutrients, sumNutrients } from "../services/nutrition";
import { targetsFor } from "../services/snapshot";
import { workingSets, type SetLike } from "../services/training";

/** Water, saved meals, recipes, and the streaks / badges / weekly summary. */
const r = Router();
r.use(auth);

const MEAL = z.enum(["breakfast", "lunch", "snacks", "dinner"]);
const ID = z.string().regex(/^[a-f0-9]{24}$/);

/** Foods a user may use: shared foods, their own, and barcode products (same rule as nutrition.ts). */
const accessible = (req: Request) => ({ $or: [{ source: { $ne: "user" as const } }, { createdBy: me(req)._id }, { barcode: { $exists: true } }] });

// ---------- Water ----------

/** About 35 ml per kg, rounded to whole 250 ml glasses, unless the user set their own goal. */
export function waterGoalFor(user: UserDoc) {
  if (user.profile?.waterGoalMl) return user.profile.waterGoalMl;
  const kg = user.profile?.weightKg ?? 70;
  return Math.min(5000, Math.max(1500, Math.round((kg * 35) / 250) * 250));
}

r.get("/water", async (req, res) => {
  const date = dateParam(req.query.date);
  const log = await WaterLog.findOne({ user: me(req)._id, date }).lean();
  res.json({ date, ml: log?.ml ?? 0, goal: waterGoalFor(me(req)) });
});

/** Adds (or with a negative amount, removes) water for a day. Never goes below zero. */
r.post("/water/add", async (req, res) => {
  const body = parse(z.object({ date: dateSchema, ml: z.number().int().min(-2000).max(2000) }), req.body);
  let log: { _id: unknown; ml: number } | null = await WaterLog.findOneAndUpdate({ user: me(req)._id, date: body.date }, { $inc: { ml: body.ml } }, { upsert: true, returnDocument: "after" }).lean();
  if (log && (log.ml < 0 || log.ml > 15000)) {
    log = await WaterLog.findOneAndUpdate({ _id: log._id }, { ml: Math.min(15000, Math.max(0, log.ml)) }, { returnDocument: "after" }).lean();
  }
  res.json({ date: body.date, ml: log?.ml ?? 0, goal: waterGoalFor(me(req)) });
});

/** Sets a day's total (safe to repeat, so the app uses it to sync water logged offline). */
r.put("/water", async (req, res) => {
  const body = parse(z.object({ date: dateSchema, ml: z.number().int().min(0).max(15000) }), req.body);
  await WaterLog.updateOne({ user: me(req)._id, date: body.date }, { ml: body.ml }, { upsert: true });
  res.json({ date: body.date, ml: body.ml, goal: waterGoalFor(me(req)) });
});

r.put("/water/goal", async (req, res) => {
  const { ml } = parse(z.object({ ml: z.number().int().min(1000).max(6000) }), req.body);
  const updated = await User.findByIdAndUpdate(me(req)._id, { "profile.waterGoalMl": ml }, { returnDocument: "after" }).lean<UserDoc>();
  res.json({ goal: waterGoalFor(updated!) });
});

// ---------- Saved meals ----------

const MAX_MEALS = 50;

/** A saved meal with today's nutrition for its items (foods can be edited, so it's worked out fresh). */
async function withTotals(req: Request, meals: Array<{ _id: Types.ObjectId; name: string; items: Array<{ food: Types.ObjectId; foodName: string; servingLabel: string; quantity: number }> }>) {
  const ids = meals.flatMap((m) => m.items.map((i) => i.food));
  const foods = new Map((await Food.find({ _id: { $in: ids }, ...accessible(req) }).lean()).map((f) => [String(f._id), f]));
  return meals.map((m) => {
    const parts = m.items.flatMap((i) => {
      const f = foods.get(String(i.food));
      if (!f) return [];
      const s = f.servings.find((x) => x.label === i.servingLabel) ?? { grams: 1 };
      return [scaleNutrients(f.per100g as Nutrients, (s.grams ?? 1) * i.quantity)];
    });
    const t = sumNutrients(parts);
    return { _id: m._id, name: m.name, items: m.items, kcal: Math.round(t.kcal), protein: Math.round(t.protein), missing: m.items.length - parts.length };
  });
}

r.get("/meals", async (req, res) => {
  const meals = await SavedMeal.find({ user: me(req)._id }).sort({ updatedAt: -1 }).lean();
  res.json({ meals: await withTotals(req, meals) });
});

/** Saves the foods logged in one meal of one day as a reusable meal. */
r.post("/meals/from-log", async (req, res) => {
  const body = parse(z.object({ name: z.string().trim().min(1).max(60), date: dateSchema, meal: MEAL }), req.body);
  if (await SavedMeal.countDocuments({ user: me(req)._id }) >= MAX_MEALS) throw new HttpError(400, `You can save up to ${MAX_MEALS} meals. Delete one first.`);
  const entries = await FoodLog.find({ user: me(req)._id, date: body.date, meal: body.meal, food: { $ne: null } }).sort({ createdAt: 1 }).lean();
  if (!entries.length) throw new HttpError(400, "Nothing from the food list is logged in this meal yet. (Photo estimates and quick adds can't be saved.)");
  const items = entries.map((e) => ({ food: e.food!, foodName: e.foodName, servingLabel: e.servingLabel ?? "grams", quantity: e.quantity ?? e.grams }));
  const saved = await SavedMeal.create({ user: me(req)._id, name: body.name, items });
  const skipped = await FoodLog.countDocuments({ user: me(req)._id, date: body.date, meal: body.meal, food: null });
  res.status(201).json({ meal: (await withTotals(req, [saved.toObject()]))[0], skipped });
});

r.delete("/meals/:id", async (req, res) => {
  const out = await SavedMeal.deleteOne({ _id: req.params.id, user: me(req)._id });
  if (!out.deletedCount) throw new HttpError(404, "Meal not found");
  res.json({ ok: true });
});

/** Logs every item of a saved meal into one meal of a day. */
r.post("/meals/:id/log", async (req, res) => {
  const body = parse(z.object({ date: dateSchema, meal: MEAL }), req.body);
  const saved = await SavedMeal.findOne({ _id: req.params.id, user: me(req)._id }).lean();
  if (!saved) throw new HttpError(404, "Meal not found");
  const foods = new Map((await Food.find({ _id: { $in: saved.items.map((i) => i.food) }, ...accessible(req) }).lean()).map((f) => [String(f._id), f]));
  const docs = saved.items.flatMap((i) => {
    const food = foods.get(String(i.food));
    if (!food) return [];
    const serving = food.servings.find((s) => s.label === i.servingLabel) ?? { label: "grams", grams: 1 };
    const grams = Math.round((serving.grams ?? 1) * i.quantity * 10) / 10;
    return [{
      user: me(req)._id, date: body.date, meal: body.meal, food: food._id,
      foodName: food.brand ? `${food.name} (${food.brand})` : food.name,
      grams, servingLabel: serving.label, quantity: i.quantity, nutrients: scaleNutrients(food.per100g as Nutrients, grams),
    }];
  });
  if (!docs.length) throw new HttpError(400, "The foods in this meal no longer exist.");
  await FoodLog.insertMany(docs);
  res.status(201).json({ count: docs.length });
});

// ---------- Recipes ----------

const MAX_RECIPES = 100;
const recipeSchema = z.object({
  name: z.string().trim().min(1).max(80),
  ingredients: z.array(z.object({ foodId: ID, grams: z.number().positive().max(20000) })).min(1, "add at least one ingredient").max(40),
  cookedGrams: z.number().min(10).max(50000).optional(),
  servingLabel: z.string().trim().min(1).max(40).default("1 katori"),
  servingGrams: z.number().positive().max(2000).default(150),
});

/** Works out the recipe's nutrition per 100 g (of the cooked dish) and creates or updates its Food. */
async function saveRecipeFood(req: Request, body: z.infer<typeof recipeSchema>, existingFood?: Types.ObjectId | null) {
  const foods = new Map((await Food.find({ _id: { $in: body.ingredients.map((i) => i.foodId) }, ...accessible(req) }).lean()).map((f) => [String(f._id), f]));
  const missing = body.ingredients.find((i) => !foods.has(i.foodId));
  if (missing) throw new HttpError(400, "One of the ingredients wasn't found. Remove it and add it again.");
  const total = sumNutrients(body.ingredients.map((i) => scaleNutrients(foods.get(i.foodId)!.per100g as Nutrients, i.grams)));
  const rawGrams = body.ingredients.reduce((n, i) => n + i.grams, 0);
  const dishGrams = body.cookedGrams ?? rawGrams;
  const per100g = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, Math.round((total[k] * 100 / dishGrams) * 100) / 100])) as Nutrients;
  const diets = body.ingredients.map((i) => foods.get(i.foodId)!.diet);
  const diet: "veg" | "egg" | "nonveg" = diets.includes("nonveg") ? "nonveg" : diets.includes("egg") ? "egg" : "veg";
  const jainFriendly = body.ingredients.every((i) => foods.get(i.foodId)!.jainFriendly);
  const fields = {
    name: body.name, category: "My recipes", diet, jainFriendly, per100g,
    servings: [{ label: body.servingLabel, grams: body.servingGrams }, { label: "whole dish", grams: Math.round(dishGrams) }, { label: "grams", grams: 1 }],
    source: "user" as const, createdBy: me(req)._id,
  };
  const ingredients = body.ingredients.map((i) => ({ food: foods.get(i.foodId)!._id, foodName: foods.get(i.foodId)!.name, grams: i.grams }));
  if (existingFood && await Food.exists({ _id: existingFood, createdBy: me(req)._id })) {
    await Food.updateOne({ _id: existingFood }, fields);
    return { foodId: existingFood, ingredients, per100g, dishGrams };
  }
  const food = await Food.create(fields);
  return { foodId: food._id, ingredients, per100g, dishGrams };
}

/** A recipe as the app shows it: with nutrition per serving and for the whole dish. */
function recipeView(rec: { _id: unknown; name: string; ingredients: unknown; cookedGrams?: number | null; servingLabel?: string | null; servingGrams?: number | null; food?: unknown }, per100g: Nutrients | null, dishGrams: number) {
  const serving = per100g ? scaleNutrients(per100g, rec.servingGrams ?? 150) : null;
  return {
    _id: rec._id, name: rec.name, ingredients: rec.ingredients, cookedGrams: rec.cookedGrams ?? null,
    servingLabel: rec.servingLabel, servingGrams: rec.servingGrams, foodId: rec.food, dishGrams: Math.round(dishGrams),
    perServing: serving ? { kcal: Math.round(serving.kcal), protein: Math.round(serving.protein * 10) / 10, carbs: Math.round(serving.carbs), fat: Math.round(serving.fat) } : null,
  };
}

r.get("/recipes", async (req, res) => {
  const recipes = await Recipe.find({ user: me(req)._id }).sort({ updatedAt: -1 }).lean();
  const foods = new Map((await Food.find({ _id: { $in: recipes.map((x) => x.food) } }).lean()).map((f) => [String(f._id), f]));
  res.json({
    recipes: recipes.map((rec) => {
      const f = foods.get(String(rec.food));
      const dish = f?.servings.find((s) => s.label === "whole dish")?.grams ?? rec.ingredients.reduce((n, i) => n + i.grams, 0);
      return recipeView(rec, (f?.per100g as Nutrients) ?? null, dish);
    }),
  });
});

r.post("/recipes", async (req, res) => {
  const body = parse(recipeSchema, req.body);
  if (await Recipe.countDocuments({ user: me(req)._id }) >= MAX_RECIPES) throw new HttpError(400, `You can save up to ${MAX_RECIPES} recipes.`);
  const saved = await saveRecipeFood(req, body);
  const rec = await Recipe.create({ user: me(req)._id, name: body.name, ingredients: saved.ingredients, cookedGrams: body.cookedGrams, servingLabel: body.servingLabel, servingGrams: body.servingGrams, food: saved.foodId });
  res.status(201).json({ recipe: recipeView(rec.toObject(), saved.per100g, saved.dishGrams) });
});

r.put("/recipes/:id", async (req, res) => {
  const body = parse(recipeSchema, req.body);
  const rec = await Recipe.findOne({ _id: req.params.id, user: me(req)._id });
  if (!rec) throw new HttpError(404, "Recipe not found");
  const saved = await saveRecipeFood(req, body, rec.food);
  rec.set({ name: body.name, ingredients: saved.ingredients, cookedGrams: body.cookedGrams ?? null, servingLabel: body.servingLabel, servingGrams: body.servingGrams, food: saved.foodId });
  await rec.save();
  res.json({ recipe: recipeView(rec.toObject(), saved.per100g, saved.dishGrams) });
});

/** Deletes the recipe and its food. Days it was already logged on keep their numbers. */
r.delete("/recipes/:id", async (req, res) => {
  const rec = await Recipe.findOneAndDelete({ _id: req.params.id, user: me(req)._id }).lean();
  if (!rec) throw new HttpError(404, "Recipe not found");
  if (rec.food) await Food.deleteOne({ _id: rec.food, createdBy: me(req)._id });
  res.json({ ok: true });
});

// ---------- Cardio and sports ----------

r.get("/activities", (_req, res) => res.json({ activities: ACTIVITIES }));

/** Sessions for one day, or the last N days with ?days=. */
r.get("/cardio", async (req, res) => {
  const date = dateParam(req.query.date);
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 1));
  const list = await CardioLog.find({ user: me(req)._id, date: { $gt: addDays(date, -days), $lte: date } }).sort({ date: -1, createdAt: -1 }).lean();
  res.json({ sessions: list, minutes: list.reduce((n, c) => n + c.minutes, 0), kcal: list.reduce((n, c) => n + c.kcal, 0) });
});

r.post("/cardio", async (req, res) => {
  const body = parse(z.object({
    date: dateSchema,
    activity: z.string().refine((a) => ACTIVITY_BY_ID.has(a), "unknown activity"),
    minutes: z.number().int().min(1).max(600),
    intensity: z.enum(["easy", "moderate", "hard"]),
    distanceKm: z.number().positive().max(300).optional(),
    notes: z.string().trim().max(200).optional(),
  }), req.body);
  const latest = await WeightLog.findOne({ user: me(req)._id }).sort({ date: -1 }).lean();
  const kg = latest?.kg ?? me(req).profile?.weightKg ?? 70;
  const session = await CardioLog.create({ ...body, user: me(req)._id, kcal: cardioKcal(body.activity, body.intensity, body.minutes, kg) });
  res.status(201).json({ session: session.toObject() });
});

r.delete("/cardio/:id", async (req, res) => {
  const out = await CardioLog.deleteOne({ _id: req.params.id, user: me(req)._id });
  if (!out.deletedCount) throw new HttpError(404, "Session not found");
  res.json({ ok: true });
});

// ---------- Health Connect / Apple Health ----------

/**
 * Daily values read from the phone's health app. Never overwrites what the user entered themselves:
 * steps typed in by hand and sleep from a check-in are kept.
 */
r.post("/health/import", async (req, res) => {
  const body = parse(z.object({
    source: z.enum(["health_connect", "apple_health"]),
    days: z.array(z.object({
      date: dateSchema,
      steps: z.number().int().min(0).max(150000).optional(),
      sleepHours: z.number().min(0).max(16).optional(),
      restingHr: z.number().min(25).max(150).optional(),
    })).min(1).max(31),
  }), req.body);
  const user = me(req)._id;
  let steps = 0, sleep = 0, hr = 0;
  for (const d of body.days) {
    if (d.steps != null) {
      const existing = await StepLog.findOne({ user, date: d.date }).lean();
      if (!existing) { await StepLog.create({ user, date: d.date, steps: d.steps, source: body.source }); steps++; }
      else if (existing.source !== "manual") { await StepLog.updateOne({ _id: existing._id }, { steps: d.steps, source: body.source }); steps++; }
    }
    if (d.sleepHours != null || d.restingHr != null) {
      const log = await RecoveryLog.findOne({ user, date: d.date });
      const set: Record<string, unknown> = {};
      if (d.restingHr != null) { set.restingHr = Math.round(d.restingHr); hr++; }
      if (d.sleepHours != null && d.sleepHours > 0 && !(log?.sleepHours && log.sleepSource !== "health")) {
        set.sleepHours = Math.round(d.sleepHours * 100) / 100; set.sleepSource = "health"; sleep++;
      }
      if (Object.keys(set).length) await RecoveryLog.updateOne({ user, date: d.date }, { $set: set }, { upsert: true });
    }
  }
  res.json({ ok: true, updated: { steps, sleep, restingHr: hr } });
});

// ---------- Body measurements ----------

const cm = z.number().min(10).max(250).nullable().optional();
r.get("/measurements", async (req, res) => {
  const list = await Measurement.find({ user: me(req)._id }).sort({ date: 1 }).limit(400).lean();
  res.json({ measurements: list.map(({ date, waist, chest, hips, arm, thigh, neck, bodyFat }) => ({ date, waist, chest, hips, arm, thigh, neck, bodyFat })) });
});

/** Saves the measurements for a day (fields left out are kept). */
r.put("/measurements", async (req, res) => {
  const { date, ...fields } = parse(z.object({
    date: dateSchema, waist: cm, chest: cm, hips: cm, arm: cm, thigh: cm, neck: cm,
    bodyFat: z.number().min(2).max(70).nullable().optional(),
  }), req.body);
  if (!Object.values(fields).some((v) => v != null)) throw new HttpError(400, "Enter at least one measurement");
  const set = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
  await Measurement.updateOne({ user: me(req)._id, date }, { $set: set }, { upsert: true });
  res.json({ ok: true });
});

r.delete("/measurements/:date", async (req, res) => {
  await Measurement.deleteOne({ user: me(req)._id, date: String(req.params.date) });
  res.json({ ok: true });
});

// ---------- Streaks, weekly summary and badges ----------

/** Consecutive days ending today (or yesterday, if today isn't logged yet) that appear in `days`. */
function currentStreak(days: Set<string>, today: string) {
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
function longestStreak(days: Set<string>) {
  let best = 0;
  for (const d of days) {
    if (days.has(addDays(d, -1))) continue; // only count from the start of each run
    let n = 0, x = d;
    while (days.has(x)) { n++; x = addDays(x, 1); }
    best = Math.max(best, n);
  }
  return best;
}
/** Monday of the week containing `date`. */
function weekStart(date: string) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, -((day + 6) % 7));
}

r.get("/progress/summary", async (req, res) => {
  const user = me(req);
  const date = dateParam(req.query.date);
  const mine = { user: user._id };
  const since = addDays(date, -400);
  const thisWeek = weekStart(date);
  const lastWeek = addDays(thisWeek, -7);

  const [foodDays, checkinDays, workouts, waterLogs, weighIns, recipeCount, stepLogs, sleepLogs, foodByDay, { targets }, cardio] = await Promise.all([
    FoodLog.distinct("date", { ...mine, date: { $gte: since } }),
    RecoveryLog.distinct("date", { ...mine, date: { $gte: since } }),
    Workout.find({ ...mine, finishedAt: { $ne: null } }, { date: 1, "exercises.sets": 1 }).lean(),
    WaterLog.find({ ...mine, date: { $gte: since } }, { date: 1, ml: 1 }).lean(),
    WeightLog.countDocuments(mine),
    Recipe.countDocuments(mine),
    StepLog.find({ ...mine, date: { $gte: lastWeek } }, { date: 1, steps: 1 }).lean(),
    RecoveryLog.find({ ...mine, date: { $gte: lastWeek } }, { date: 1, sleepHours: 1 }).lean(),
    FoodLog.aggregate<{ _id: string; kcal: number; protein: number }>([
      { $match: { ...mine, date: { $gte: addDays(date, -84) } } },
      { $group: { _id: "$date", kcal: { $sum: "$nutrients.kcal" }, protein: { $sum: "$nutrients.protein" } } },
    ]),
    targetsFor(user, date),
    CardioLog.find({ ...mine, date: { $gte: lastWeek } }, { date: 1, minutes: 1, kcal: 1 }).lean(),
  ]);

  const foodSet = new Set(foodDays as string[]);
  const checkinSet = new Set(checkinDays as string[]);
  const waterGoal = waterGoalFor(user);
  const waterHitDays = waterLogs.filter((w) => w.ml >= waterGoal).length;

  // Workout weeks in a row with at least 2 sessions (this week counts once it reaches 2).
  const perWeek = new Map<string, number>();
  for (const w of workouts) perWeek.set(weekStart(w.date), (perWeek.get(weekStart(w.date)) ?? 0) + 1);
  let wk = (perWeek.get(thisWeek) ?? 0) >= 2 ? thisWeek : lastWeek;
  let workoutWeeks = 0;
  while ((perWeek.get(wk) ?? 0) >= 2) { workoutWeeks++; wk = addDays(wk, -7); }

  const proteinHit = (p: number) => p >= targets.protein * 0.9;
  // Weeks (in the last 12) with protein hit on 5+ days.
  const hitsPerWeek = new Map<string, number>();
  for (const d of foodByDay) if (proteinHit(d.protein)) hitsPerWeek.set(weekStart(d._id), (hitsPerWeek.get(weekStart(d._id)) ?? 0) + 1);
  const proteinWeek = Math.max(0, ...hitsPerWeek.values());

  function weekStats(start: string) {
    const end = addDays(start, 6);
    const inWeek = (d: string) => d >= start && d <= end && d <= date;
    const ws = workouts.filter((w) => inWeek(w.date));
    const fd = foodByDay.filter((d) => inWeek(d._id));
    const steps = stepLogs.filter((s) => inWeek(s.date));
    const sleep = sleepLogs.filter((s) => inWeek(s.date) && s.sleepHours);
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    return {
      start, end,
      workouts: ws.length,
      sets: ws.reduce((n, w) => n + w.exercises.reduce((m, e) => m + workingSets(e.sets as SetLike[]).length, 0), 0),
      foodDays: fd.length,
      avgKcal: avg(fd.map((d) => d.kcal)) != null ? Math.round(avg(fd.map((d) => d.kcal))!) : null,
      avgProtein: avg(fd.map((d) => d.protein)) != null ? Math.round(avg(fd.map((d) => d.protein))!) : null,
      proteinDays: fd.filter((d) => proteinHit(d.protein)).length,
      avgSteps: avg(steps.map((s) => s.steps)) != null ? Math.round(avg(steps.map((s) => s.steps))!) : null,
      avgSleep: avg(sleep.map((s) => s.sleepHours!)) != null ? Math.round(avg(sleep.map((s) => s.sleepHours!))! * 10) / 10 : null,
      waterDays: waterLogs.filter((w) => inWeek(w.date) && w.ml >= waterGoal).length,
      cardioMinutes: cardio.filter((c) => inWeek(c.date)).reduce((n, c) => n + c.minutes, 0),
    };
  }

  const longestFood = longestStreak(foodSet);
  const badge = (id: string, icon: string, title: string, description: string, value: number, target: number) =>
    ({ id, icon, title, description, value: Math.min(value, target), target, earned: value >= target });

  res.json({
    streaks: {
      logging: currentStreak(foodSet, date),
      checkin: currentStreak(checkinSet, date),
      workoutWeeks,
      longestLogging: longestFood,
    },
    thisWeek: weekStats(thisWeek),
    lastWeek: weekStats(lastWeek),
    targets: { protein: targets.protein, kcal: targets.kcal, water: waterGoal },
    badges: [
      badge("first_workout", "barbell", "First workout", "Finish your first workout", workouts.length, 1),
      badge("workouts_10", "barbell", "Ten sessions", "Finish 10 workouts", workouts.length, 10),
      badge("workouts_50", "trophy", "Fifty sessions", "Finish 50 workouts", workouts.length, 50),
      badge("workouts_100", "medal", "Century", "Finish 100 workouts", workouts.length, 100),
      badge("streak_7", "flame", "One full week", "Log food 7 days in a row", longestFood, 7),
      badge("streak_30", "flame", "Habit formed", "Log food 30 days in a row", longestFood, 30),
      badge("protein_week", "nutrition", "Protein week", "Hit your protein target on 5 days in one week", proteinWeek, 5),
      badge("checkin_7", "sunny", "Morning person", "Do 7 morning check-ins", checkinSet.size, 7),
      badge("water_7", "water", "Well hydrated", "Reach your water goal on 7 days", waterHitDays, 7),
      badge("weighins_14", "scale", "On the scale", "Log your weight 14 times", weighIns, 14),
      badge("consistent_4", "calendar", "Consistent", "Train at least twice a week for 4 weeks in a row", workoutWeeks, 4),
      badge("first_recipe", "book", "Home chef", "Save your first recipe", recipeCount, 1),
    ],
  });
});

export default r;
