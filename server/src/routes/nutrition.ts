import express, { Router, type Request } from "express";
import type { QueryFilter } from "mongoose";
import { z } from "zod";
import { config } from "../config";
import { auth, dateSchema, HttpError, me, parse } from "../http";
import { Food, FoodLog, FoodReport, NUTRIENT_KEYS, PhotoScan, type Nutrients } from "../models";
import { dateParam } from "../services/dates";
import { scaleNutrients, sumNutrients } from "../services/nutrition";
import { analyzePhoto, analyzeText, photoEnabled, providerLabel, sharesForTraining } from "../services/photo";
import { targetsFor } from "../services/snapshot";

const r = Router();
r.use(auth);

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Foods this user may open and log: shared foods, their own, and barcode products (shared by design). */
const accessible = (req: Request) => ({ $or: [{ source: { $ne: "user" as const } }, { createdBy: me(req)._id }, { barcode: { $exists: true } }] });

/** Hides who added a food; flags barcode products typed in by another user so the app can ask for a label check. */
function publicFood<F extends { source?: string | null; createdBy?: unknown }>(req: Request, food: F) {
  const { createdBy, ...rest } = food;
  return { ...rest, communityAdded: food.source === "user" && String(createdBy) !== String(me(req)._id) };
}

const dietFilter = (diet?: string): QueryFilter<unknown> => {
  if (diet === "veg") return { diet: "veg" };
  if (diet === "jain") return { diet: "veg", jainFriendly: true };
  if (diet === "eggetarian") return { diet: { $in: ["veg", "egg"] } };
  return {};
};

r.get("/foods/search", async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  const filter = req.query.filter === "diet" ? dietFilter(me(req).profile?.diet ?? undefined) : {};
  // Seed and barcode foods are shared; foods a user typed in are only visible to them.
  const visibility = { $or: [{ source: { $ne: "user" } }, { createdBy: me(req)._id }] };
  const rx = new RegExp(escapeRegex(q), "i");
  const query: QueryFilter<unknown> = q
    ? { ...filter, $and: [visibility, { $or: [{ name: rx }, { aliases: rx }, { brand: rx }] }] }
    : { ...filter, ...visibility };
  if (!q) return res.json({ foods: await Food.find(query).sort({ name: 1 }).limit(40).lean() });

  const foods = await Food.find(query).limit(40).lean();
  const starts = new RegExp(`^${escapeRegex(q)}`, "i");
  foods.sort((a, b) => Number(starts.test(b.name)) - Number(starts.test(a.name)) || a.name.length - b.name.length);
  res.json({ foods: foods.slice(0, 25) });
});

r.get("/foods/recent", async (req, res) => {
  const recent = await FoodLog.aggregate([
    { $match: { user: me(req)._id, food: { $ne: null } } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: "$food", lastGrams: { $first: "$grams" }, lastServing: { $first: "$servingLabel" }, lastQty: { $first: "$quantity" }, at: { $first: "$createdAt" } } },
    { $sort: { at: -1 } },
    { $limit: 15 },
  ]);
  const foods = await Food.find({ _id: { $in: recent.map((x) => x._id) } }).lean();
  const byId = new Map(foods.map((f) => [String(f._id), f]));
  res.json({
    recent: recent.flatMap((x) => {
      const food = byId.get(String(x._id));
      return food ? [{ food: publicFood(req, food), grams: x.lastGrams, servingLabel: x.lastServing, quantity: x.lastQty }] : [];
    }),
  });
});

/** Open Food Facts reports nutrients per 100 g in grams; convert to our units. */
function fromOpenFoodFacts(n: Record<string, number | undefined>): Nutrients {
  const g = (k: string, mult = 1) => Math.round((Number(n[`${k}_100g`] ?? 0) || 0) * mult * 100) / 100;
  const kcal = g("energy-kcal") || Math.round(g("energy") / 4.184);
  return {
    kcal, protein: g("proteins"), carbs: g("carbohydrates"), fat: g("fat"), fiber: g("fiber"),
    iron: g("iron", 1000), calcium: g("calcium", 1000), b12: g("vitamin-b12", 1e6), vitD: g("vitamin-d", 1e6),
    sodium: g("sodium", 1000), potassium: g("potassium", 1000), magnesium: g("magnesium", 1000), zinc: g("zinc", 1000),
  };
}

r.get("/foods/barcode/:code", async (req, res) => {
  const code = req.params.code.replace(/\D/g, "");
  if (code.length < 8 || code.length > 14) throw new HttpError(400, "Invalid barcode");
  // Prefer the user's own entry, then Open Food Facts, then one another user typed in.
  const existing = (await Food.findOne({ barcode: code, createdBy: me(req)._id }).lean())
    ?? (await Food.findOne({ barcode: code, source: { $ne: "user" } }).lean())
    ?? (await Food.findOne({ barcode: code }).lean());
  if (existing) return res.json({ food: publicFood(req, existing) });

  let product: { product_name?: string; brands?: string; nutriments?: Record<string, number>; serving_quantity?: number; serving_size?: string } | undefined;
  try {
    const resp = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,nutriments,serving_quantity,serving_size`, {
      headers: { "User-Agent": "LiftIQ/1.0 (fitness app)" },
      signal: AbortSignal.timeout(8000),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { status?: number; product?: typeof product };
      if (data.status === 1) product = data.product;
    }
  } catch (e) {
    console.warn("[barcode] Open Food Facts lookup failed:", (e as Error).message);
  }
  if (!product?.product_name || !product.nutriments) {
    return res.status(404).json({ error: "Product not found. Add it from the nutrition label.", notFound: true, barcode: code });
  }
  const servings = [{ label: "grams", grams: 1 }];
  if (product.serving_quantity && product.serving_quantity > 0) servings.unshift({ label: `1 serving${product.serving_size ? ` (${product.serving_size})` : ""}`, grams: Number(product.serving_quantity) });
  try {
    const food = await Food.create({
      name: product.product_name, brand: product.brands?.split(",")[0]?.trim(), barcode: code, category: "Packaged",
      per100g: fromOpenFoodFacts(product.nutriments), servings, source: "openfoodfacts",
    });
    res.json({ food: food.toObject() });
  } catch (e) {
    // Someone else scanned the same new product a moment ago: use their entry.
    if ((e as { code?: number }).code !== 11000) throw e;
    const food = await Food.findOne({ barcode: code, source: "openfoodfacts" }).lean();
    if (!food) throw e;
    res.json({ food: publicFood(req, food) });
  }
});

/** Flags a problem with a food for review (e.g. wrong calories). Limited to 20 reports a day. */
r.post("/foods/:id/report", async (req, res) => {
  const body = parse(z.object({ reason: z.enum(["wrong_values", "wrong_name", "duplicate", "other"]), note: z.string().trim().max(300).optional() }), req.body);
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) throw new HttpError(400, "Invalid id");
  const food = await Food.findOne({ _id: req.params.id, ...accessible(req) }).lean();
  if (!food) throw new HttpError(404, "Food not found");
  const today = await FoodReport.countDocuments({ user: me(req)._id, createdAt: { $gte: new Date(Date.now() - 86_400_000) } });
  if (today >= 20) throw new HttpError(429, "Thanks for all the reports today. Please send more tomorrow.");
  await FoodReport.create({ user: me(req)._id, food: food._id, foodName: food.name, reason: body.reason, note: body.note });
  res.status(201).json({ ok: true });
});

r.get("/foods/:id", async (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) throw new HttpError(400, "Invalid id");
  const food = await Food.findOne({ _id: req.params.id, ...accessible(req) }).lean();
  if (!food) throw new HttpError(404, "Food not found");
  res.json({ food: publicFood(req, food) });
});

const nutrientsSchema = z.object(Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, z.number().min(0).max(k === "kcal" ? 950 : 100000).default(0)])) as Record<(typeof NUTRIENT_KEYS)[number], z.ZodDefault<z.ZodNumber>>);

/** Custom food, e.g. a packaged product entered from its nutrition label. */
r.post("/foods", async (req, res) => {
  const body = parse(z.object({
    name: z.string().trim().min(1).max(120),
    brand: z.string().trim().max(80).optional(),
    barcode: z.string().regex(/^\d{8,14}$/).optional(),
    diet: z.enum(["veg", "egg", "nonveg"]).default("veg"),
    per100g: nutrientsSchema,
    servingGrams: z.number().positive().max(2000).optional(),
    servingLabel: z.string().trim().max(40).optional(),
  }), req.body);
  if (body.per100g.protein + body.per100g.carbs + body.per100g.fat > 105) {
    throw new HttpError(400, "Protein, carbs and fat add up to more than 100 g per 100 g. Check that you used the per 100 g column.");
  }
  const servings = [{ label: "grams", grams: 1 }];
  if (body.servingGrams) servings.unshift({ label: body.servingLabel || "1 serving", grams: body.servingGrams });
  const food = await Food.create({ ...body, category: "My foods", servings, source: "user", createdBy: me(req)._id });
  res.status(201).json({ food: food.toObject() });
});

r.get("/nutrition/day", async (req, res) => {
  const date = dateParam(req.query.date);
  const [entries, { targets }] = await Promise.all([
    FoodLog.find({ user: me(req)._id, date }).sort({ createdAt: 1 }).lean(),
    targetsFor(me(req), date),
  ]);
  res.json({ date, entries, totals: sumNutrients(entries.map((e) => e.nutrients as Nutrients)), targets });
});

r.post("/nutrition/log", async (req, res) => {
  const body = parse(z.object({
    date: dateSchema,
    meal: z.enum(["breakfast", "lunch", "snacks", "dinner"]),
    foodId: z.string().regex(/^[a-f0-9]{24}$/),
    servingLabel: z.string().max(80),
    quantity: z.number().positive().max(5000),
    clientId: z.string().min(8).max(64).optional(),
  }), req.body);
  // A retried offline upload: return what was already saved.
  if (body.clientId) {
    const existing = await FoodLog.findOne({ user: me(req)._id, clientId: body.clientId }).lean();
    if (existing) return res.status(201).json({ entry: existing, duplicate: true });
  }
  const food = await Food.findOne({ _id: body.foodId, ...accessible(req) }).lean();
  if (!food) throw new HttpError(404, "Food not found");
  const serving = food.servings.find((s) => s.label === body.servingLabel) ?? { label: "grams", grams: 1 };
  const grams = Math.round((serving.grams ?? 1) * body.quantity * 10) / 10;
  const entry = await FoodLog.create({
    user: me(req)._id, date: body.date, meal: body.meal, food: food._id,
    foodName: food.brand ? `${food.name} (${food.brand})` : food.name,
    grams, servingLabel: serving.label, quantity: body.quantity,
    nutrients: scaleNutrients(food.per100g as Nutrients, grams), clientId: body.clientId,
  });
  res.status(201).json({ entry: entry.toObject() });
});

// ---------- Photo food logging ----------
const DAY_MS = 24 * 60 * 60 * 1000;

async function photoStatus(req: Request) {
  const used = await PhotoScan.countDocuments({ user: me(req)._id, createdAt: { $gte: new Date(Date.now() - DAY_MS) } });
  return {
    enabled: photoEnabled(), provider: providerLabel(), sharesForTraining: sharesForTraining(),
    consent: Boolean(me(req).photoConsentAt), remaining: Math.max(0, config.photoDailyLimit - used), dailyLimit: config.photoDailyLimit,
  };
}

r.get("/foods/photo/status", async (req, res) => {
  res.json(await photoStatus(req));
});

/** Best database match for a name the AI gave, or null. Prefers exact, then starts-with, then shortest name. */
async function matchFood(req: Request, terms: string[]) {
  const visibility = { $or: [{ source: { $ne: "user" } }, { createdBy: me(req)._id }] };
  for (const term of terms.map((t) => t.trim()).filter((t) => t.length >= 2).slice(0, 5)) {
    const rx = new RegExp(escapeRegex(term), "i");
    const query: QueryFilter<unknown> = { $and: [visibility, { $or: [{ name: rx }, { aliases: rx }] }] };
    const foods = await Food.find(query).limit(15).lean();
    if (!foods.length) continue;
    const t = term.toLowerCase();
    const score = (f: (typeof foods)[number]) => {
      const names = [f.name, ...(f.aliases ?? [])].map((n) => n.toLowerCase());
      return names.includes(t) ? 0 : names.some((n) => n.startsWith(t)) ? 1 : 2;
    };
    foods.sort((a, b) => score(a) - score(b) || a.name.length - b.name.length);
    return foods[0];
  }
  return null;
}

// The large body limit applies only here, after auth has run (r.use(auth) above), so strangers can't send 8 MB requests.
r.post("/foods/photo", express.json({ limit: "8mb" }), async (req, res) => {
  const body = parse(z.object({
    image: z.string().min(100).max(7_000_000), // base64; the app resizes photos to ~1024 px first
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]).default("image/jpeg"),
  }), req.body);
  const status = await photoStatus(req);
  if (!status.enabled) throw new HttpError(503, "Photo logging isn't set up on the server yet.");
  if (!status.consent) throw new HttpError(403, "Please allow photo recognition first");
  if (status.remaining <= 0) throw new HttpError(429, `You've used all ${status.dailyLimit} photo scans for today. Search or scan a barcode instead.`);

  const scan = await PhotoScan.create({ user: me(req)._id, provider: config.photoProvider });
  let result;
  try {
    result = await analyzePhoto(body.image, body.mimeType);
  } catch (e) {
    await PhotoScan.deleteOne({ _id: scan._id }); // failed scans don't count toward the daily limit
    throw e;
  }
  const items = await Promise.all(result.items.slice(0, 12).map(async (it) => ({
    name: it.name,
    grams: Math.max(1, Math.round(it.grams)),
    confidence: it.confidence,
    food: await matchFood(req, [it.name, ...it.searchTerms]),
    estimate: it.per100g,
  })));
  res.json({ items, notes: result.notes, remaining: status.remaining - 1 });
});

/** A typed or dictated meal ("2 roti, 1 katori dal, thoda chawal"): same consent, limit and review flow as photos. */
r.post("/foods/describe", async (req, res) => {
  const body = parse(z.object({ text: z.string().trim().min(2).max(500) }), req.body);
  const status = await photoStatus(req);
  if (!status.enabled) throw new HttpError(503, "AI food logging isn't set up on the server yet.");
  if (!status.consent) throw new HttpError(403, "Please allow AI food recognition first");
  if (status.remaining <= 0) throw new HttpError(429, `You've used all ${status.dailyLimit} AI food logs for today. Search for the food instead.`);

  const scan = await PhotoScan.create({ user: me(req)._id, provider: config.photoProvider });
  let result;
  try {
    result = await analyzeText(body.text);
  } catch (e) {
    await PhotoScan.deleteOne({ _id: scan._id });
    throw e;
  }
  const items = await Promise.all(result.items.slice(0, 12).map(async (it) => ({
    name: it.name,
    grams: Math.max(1, Math.round(it.grams)),
    confidence: it.confidence,
    food: await matchFood(req, [it.name, ...it.searchTerms]),
    estimate: it.per100g,
  })));
  res.json({ items, notes: result.notes, remaining: status.remaining - 1 });
});

/** Logs the items the user reviewed. Matched foods use database values; others use the AI's estimate. */
r.post("/nutrition/log-photo", async (req, res) => {
  const est = z.object({
    kcal: z.number().min(0).max(950), protein: z.number().min(0).max(100), carbs: z.number().min(0).max(100),
    fat: z.number().min(0).max(100), fiber: z.number().min(0).max(100),
  });
  const body = parse(z.object({
    date: dateSchema,
    meal: z.enum(["breakfast", "lunch", "snacks", "dinner"]),
    items: z.array(z.object({
      foodId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
      name: z.string().trim().min(1).max(120),
      grams: z.number().positive().max(3000),
      estimate: est.optional(),
    })).min(1).max(12),
  }), req.body);

  const docs = [];
  for (const it of body.items) {
    const food = it.foodId ? await Food.findOne({ _id: it.foodId, ...accessible(req) }).lean() : null;
    if (food) {
      docs.push({
        user: me(req)._id, date: body.date, meal: body.meal, food: food._id,
        foodName: food.brand ? `${food.name} (${food.brand})` : food.name,
        grams: it.grams, servingLabel: "grams", quantity: it.grams,
        nutrients: scaleNutrients(food.per100g as Nutrients, it.grams),
      });
    } else if (it.estimate) {
      const per100g = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, (it.estimate as Record<string, number>)[k] ?? 0])) as Nutrients;
      docs.push({
        user: me(req)._id, date: body.date, meal: body.meal,
        foodName: `${it.name} (AI estimate)`, grams: it.grams, servingLabel: "grams", quantity: it.grams,
        nutrients: scaleNutrients(per100g, it.grams),
      });
    } else {
      throw new HttpError(400, `No nutrition data for "${it.name}"`);
    }
  }
  const entries = await FoodLog.insertMany(docs);
  res.status(201).json({ count: entries.length });
});

const mealSchema = z.enum(["breakfast", "lunch", "snacks", "dinner"]);

/**
 * Edits a logged entry: its meal, and/or its amount.
 * Entries from the food database are recalculated from the food. Others (photo estimates, quick adds)
 * have no food to recalculate from, so their nutrients scale with the amount.
 */
r.patch("/nutrition/log/:id", async (req, res) => {
  const body = parse(z.object({
    meal: mealSchema.optional(),
    quantity: z.number().positive().max(5000).optional(),
    servingLabel: z.string().max(80).optional(),
  }), req.body);
  const entry = await FoodLog.findOne({ _id: req.params.id, user: me(req)._id });
  if (!entry) throw new HttpError(404, "Entry not found");
  if (body.meal) entry.meal = body.meal;

  if (body.quantity !== undefined || body.servingLabel !== undefined) {
    const quantity = body.quantity ?? entry.quantity ?? 1;
    const food = entry.food ? await Food.findOne({ _id: entry.food, ...accessible(req) }).lean() : null;
    if (food) {
      const label = body.servingLabel ?? entry.servingLabel ?? "grams";
      const serving = food.servings.find((s) => s.label === label) ?? { label: "grams", grams: 1 };
      const grams = Math.round((serving.grams ?? 1) * quantity * 10) / 10;
      entry.set({ servingLabel: serving.label, quantity, grams, nutrients: scaleNutrients(food.per100g as Nutrients, grams) });
    } else {
      const factor = quantity / (entry.quantity || 1);
      const old = entry.nutrients as unknown as Nutrients;
      const scaled = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, Math.round((old[k] ?? 0) * factor * 100) / 100])) as Nutrients;
      entry.set({ quantity, grams: Math.round(entry.grams * factor * 10) / 10, nutrients: scaled });
    }
  }
  await entry.save();
  res.json({ entry: entry.toObject() });
});

/** Copies one meal from another day, e.g. "same breakfast as yesterday". */
r.post("/nutrition/copy", async (req, res) => {
  const body = parse(z.object({ from: dateSchema, to: dateSchema, meal: mealSchema }), req.body);
  if (body.from === body.to) throw new HttpError(400, "Pick a different day to copy from");
  const source = await FoodLog.find({ user: me(req)._id, date: body.from, meal: body.meal }).sort({ createdAt: 1 }).limit(50).lean();
  if (!source.length) return res.json({ count: 0 });
  await FoodLog.insertMany(source.map(({ _id, createdAt, updatedAt, ...e }) => ({ ...e, date: body.to })));
  res.status(201).json({ count: source.length });
});

/** Logs calories and macros directly, for food that isn't in the database (e.g. a restaurant meal). */
r.post("/nutrition/quick", async (req, res) => {
  const body = parse(z.object({
    date: dateSchema,
    meal: mealSchema,
    name: z.string().trim().max(80).optional(),
    kcal: z.number().min(1).max(5000),
    protein: z.number().min(0).max(500).default(0),
    carbs: z.number().min(0).max(1000).default(0),
    fat: z.number().min(0).max(500).default(0),
    clientId: z.string().min(8).max(64).optional(),
  }), req.body);
  if (body.clientId) {
    const existing = await FoodLog.findOne({ user: me(req)._id, clientId: body.clientId }).lean();
    if (existing) return res.status(201).json({ entry: existing, duplicate: true });
  }
  const nutrients = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Nutrients;
  Object.assign(nutrients, { kcal: body.kcal, protein: body.protein, carbs: body.carbs, fat: body.fat });
  const entry = await FoodLog.create({
    user: me(req)._id, date: body.date, meal: body.meal,
    foodName: body.name || "Quick add", grams: 0, servingLabel: "quick add", quantity: 1, nutrients, clientId: body.clientId,
  });
  res.status(201).json({ entry: entry.toObject() });
});

r.delete("/nutrition/log/:id", async (req, res) => {
  const out = await FoodLog.deleteOne({ _id: req.params.id, user: me(req)._id });
  if (!out.deletedCount) throw new HttpError(404, "Entry not found");
  res.json({ ok: true });
});

export default r;
