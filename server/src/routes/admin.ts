import { Router } from "express";
import { z } from "zod";
import { auth, HttpError, parse, requireAdmin } from "../http";
import { Food, FoodReport, NUTRIENT_KEYS } from "../models";

/**
 * Food review, for the people listed in ADMIN_EMAILS: fix values against IFCT 2017 or the packet label,
 * mark foods verified, and close reports. Reporters stay anonymous here.
 */
const r = Router();
r.use("/admin", auth, requireAdmin);

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Shared foods only: private foods typed in by a user (no barcode) are theirs alone. */
const shared = { $or: [{ source: { $ne: "user" as const } }, { barcode: { $exists: true } }] };

r.get("/admin/foods", async (req, res) => {
  const filter = String(req.query.filter ?? "reported");
  const q = String(req.query.q ?? "").trim();
  const open = await FoodReport.aggregate<{ _id: unknown; count: number }>([{ $match: { status: "open" } }, { $group: { _id: "$food", count: { $sum: 1 } } }]);
  const reportCount = new Map(open.map((x) => [String(x._id), x.count]));
  const query: Record<string, unknown> = { ...shared };
  if (q) query.$and = [{ $or: [{ name: new RegExp(escapeRegex(q), "i") }, { aliases: new RegExp(escapeRegex(q), "i") }] }];
  if (filter === "reported") query._id = { $in: open.map((x) => x._id) };
  else if (filter === "unverified") query.verified = { $ne: true };
  else if (filter === "verified") query.verified = true;
  const foods = await Food.find(query).sort({ name: 1 }).limit(100).lean();
  const [total, verified] = await Promise.all([Food.countDocuments(shared), Food.countDocuments({ ...shared, verified: true })]);
  res.json({
    foods: foods.map(({ createdBy, ...f }) => ({ ...f, openReports: reportCount.get(String(f._id)) ?? 0 })),
    counts: { total, verified, reported: open.length },
  });
});

r.get("/admin/foods/:id", async (req, res) => {
  const food = await Food.findOne({ _id: req.params.id, ...shared }).lean();
  if (!food) throw new HttpError(404, "Food not found");
  const reports = await FoodReport.find({ food: food._id }).sort({ createdAt: -1 }).limit(50).lean();
  const { createdBy, ...rest } = food;
  res.json({ food: rest, reports: reports.map(({ user, ...x }) => x) });
});

const nutrients = z.object(Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, z.number().min(0).max(k === "kcal" ? 950 : 100000)])) as Record<(typeof NUTRIENT_KEYS)[number], z.ZodNumber>).partial();

/** Corrects a food. verified: true marks it checked; resolveReports closes its open reports as fixed. */
r.put("/admin/foods/:id", async (req, res) => {
  const body = parse(z.object({
    name: z.string().trim().min(1).max(120).optional(),
    aliases: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    per100g: nutrients.optional(),
    servings: z.array(z.object({ label: z.string().trim().min(1).max(40), grams: z.number().positive().max(5000) })).min(1).max(10).optional(),
    verified: z.boolean().optional(),
    resolveReports: z.boolean().default(false),
  }), req.body);
  const food = await Food.findOne({ _id: req.params.id, ...shared });
  if (!food) throw new HttpError(404, "Food not found");
  if (body.name) food.name = body.name;
  if (body.aliases) food.set("aliases", body.aliases);
  if (body.per100g) food.set("per100g", { ...(food.toObject().per100g ?? {}), ...body.per100g });
  if (body.servings) {
    const withGrams = body.servings.some((s) => s.label === "grams") ? body.servings : [...body.servings, { label: "grams", grams: 1 }];
    food.set("servings", withGrams);
  }
  if (body.verified !== undefined) { food.verified = body.verified; food.verifiedAt = body.verified ? new Date() : undefined; }
  await food.save();
  if (body.resolveReports) await FoodReport.updateMany({ food: food._id, status: "open" }, { status: "fixed" });
  const { createdBy, ...rest } = food.toObject();
  res.json({ food: rest });
});

r.post("/admin/reports/:id", async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(["fixed", "dismissed"]) }), req.body);
  const out = await FoodReport.updateOne({ _id: req.params.id }, { status });
  if (!out.matchedCount) throw new HttpError(404, "Report not found");
  res.json({ ok: true });
});

export default r;
