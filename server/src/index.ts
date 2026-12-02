import os from "node:os";
import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { config } from "./config";
import { SEED_FOODS } from "./data/foods";
import { connectDb } from "./db";
import { errorHandler } from "./http";
import { Food } from "./models";
import authRoutes from "./routes/auth";
import dailyRoutes from "./routes/daily";
import nutritionRoutes from "./routes/nutrition";
import workoutRoutes from "./routes/workouts";
import { getCoach } from "./services/coach";

/** Insert any seed foods that aren't in the database yet (safe to run on every start). */
async function seedFoods() {
  const existing = new Set((await Food.find({ source: "seed" }, { name: 1 }).lean()).map((f) => f.name));
  const missing = SEED_FOODS.filter((f) => !existing.has(f.name));
  if (missing.length) await Food.insertMany(missing);
  console.log(`[seed] ${SEED_FOODS.length} foods available${missing.length ? ` (added ${missing.length})` : ""}`);
}

function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => i!.address);
}

async function main() {
  await connectDb();
  await seedFoods();

  const app = express();
  // Hosts like Render/Railway/Fly sit behind one proxy; trust it so rate limits see the real client IP.
  if (config.isProd) app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet());
  // The mobile app sends no Origin header, so CORS only affects browsers (e.g. a future web app).
  app.use(cors(config.corsOrigins.length ? { origin: config.corsOrigins } : {}));
  // Overall flood protection. Generous because many phones can share one mobile-carrier IP address.
  app.use("/api", rateLimit({
    windowMs: 60_000, limit: 600, standardHeaders: "draft-8", legacyHeaders: false,
    message: { error: "Too many requests. Please wait a minute and try again." },
  }));
  app.use("/api/foods/photo", express.json({ limit: "8mb" })); // photos (base64); everything else stays small
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => res.json({ ok: true, coach: getCoach().name }));
  app.use("/api", authRoutes, nutritionRoutes, workoutRoutes, dailyRoutes);
  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
  app.use(errorHandler);

  app.listen(config.port, "0.0.0.0", () => {
    console.log(`[server] LiftIQ API on http://localhost:${config.port}`);
    for (const ip of lanAddresses()) console.log(`[server] On your Wi-Fi: http://${ip}:${config.port}`);
    console.log(`[server] AI coach: ${getCoach().name}`);
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
