import { Router } from "express";
import type { QueryFilter } from "mongoose";
import { z } from "zod";
import { auth, dateSchema, HttpError, me, parse } from "../http";
import { Food, FoodLog, NUTRIENT_KEYS, type Nutrients } from "../models";
import { dateParam } from "../services/dates";
import { scaleNutrients, sumNutrients } from "../services/nutrition";
import { targetsFor } from "../services/snapshot";

const r = Router();
r.use(auth);

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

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
  res.json({ recent: recent.map((x) => ({ food: byId.get(String(x._id)), grams: x.lastGrams, servingLabel: x.lastServing, quantity: x.lastQty })).filter((x) => x.food) });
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
  const existing = await Food.findOne({ barcode: code }).lean();
  if (existing) return res.json({ food: existing });

  let product: { product_name?: string; brands?: string; nutriments?: Record<string, number>; serving_quantity?: number; serving_size?: string } | undefined;
  try {
    const resp = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,nutriments,serving_quantity,serving_size`, {
      headers: { "User-Agent": "LiftIQ/0.1 (fitness app prototype)" },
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
  const food = await Food.create({
    name: product.product_name, brand: product.brands?.split(",")[0]?.trim(), barcode: code, category: "Packaged",
    per100g: fromOpenFoodFacts(product.nutriments), servings, source: "openfoodfacts",
  });
  res.json({ food: food.toObject() });
});

r.get("/foods/:id", async (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) throw new HttpError(400, "Invalid id");
  const food = await Food.findById(req.params.id).lean();
  if (!food || (food.source === "user" && String(food.createdBy) !== String(me(req)._id))) throw new HttpError(404, "Food not found");
  res.json({ food });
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
  }), req.body);
  const food = await Food.findById(body.foodId).lean();
  if (!food) throw new HttpError(404, "Food not found");
  const serving = food.servings.find((s) => s.label === body.servingLabel) ?? { label: "grams", grams: 1 };
  const grams = Math.round((serving.grams ?? 1) * body.quantity * 10) / 10;
  const entry = await FoodLog.create({
    user: me(req)._id, date: body.date, meal: body.meal, food: food._id,
    foodName: food.brand ? `${food.name} (${food.brand})` : food.name,
    grams, servingLabel: serving.label, quantity: body.quantity,
    nutrients: scaleNutrients(food.per100g as Nutrients, grams),
  });
  res.status(201).json({ entry: entry.toObject() });
});

r.delete("/nutrition/log/:id", async (req, res) => {
  const out = await FoodLog.deleteOne({ _id: req.params.id, user: me(req)._id });
  if (!out.deletedCount) throw new HttpError(404, "Entry not found");
  res.json({ ok: true });
});

export default r;
