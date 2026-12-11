import os from "node:os";
import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import mongoose from "mongoose";
import { config } from "./config";
import { SEED_FOODS } from "./data/foods";
import { connectDb } from "./db";
import { errorHandler } from "./http";
import { Food } from "./models";
import authRoutes from "./routes/auth";
import dailyRoutes from "./routes/daily";
import habitRoutes from "./routes/habits";
import socialRoutes from "./routes/social";
import adminRoutes from "./routes/admin";
import nutritionRoutes from "./routes/nutrition";
import workoutRoutes from "./routes/workouts";
import { startCleanup } from "./services/cleanup";
import { getCoach } from "./services/coach";
import { privacyPage, termsPage } from "./services/legal";

/** Insert any seed foods that aren't in the database yet (safe to run on every start). */
async function seedFoods() {
  const existing = new Set((await Food.find({ source: "seed" }, { name: 1 }).lean()).map((f) => f.name));
  const missing = SEED_FOODS.filter((f) => !existing.has(f.name));
  if (missing.length) await Food.insertMany(missing);
  console.log(`[seed] ${SEED_FOODS.length} foods available${missing.length ? ` (added ${missing.length})` : ""}`);
}

/**
 * Render's free plan puts the server to sleep after 15 minutes without requests, and the next app open
 * then waits ~50 seconds. Pinging our own public address every 10 minutes keeps it awake.
 * Render sets RENDER_EXTERNAL_URL; on other hosts set KEEP_ALIVE_URL. KEEP_ALIVE=false turns it off.
 */
function startKeepAlive() {
  const base = (process.env.KEEP_ALIVE_URL || process.env.RENDER_EXTERNAL_URL || "").trim().replace(/\/+$/, "");
  if (!base || process.env.KEEP_ALIVE?.trim() === "false") return;
  const ping = () => fetch(`${base}/health`, { signal: AbortSignal.timeout(30_000) }).catch((e: Error) => console.warn("[keep-alive] ping failed:", e.message));
  setInterval(ping, 10 * 60_000).unref();
  console.log(`[keep-alive] pinging ${base}/health every 10 minutes`);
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
  // Bodies stay small. Photo uploads (base64, up to 8 MB) are read by their own route, after the login check.
  const smallJson = express.json({ limit: "1mb" });
  app.use((req, res, next) => (req.path.replace(/\/+$/, "") === "/api/foods/photo" ? next() : smallJson(req, res, next)));

  // Public pages the App Store and Play Store require.
  app.get("/privacy", (_req, res) => res.type("html").send(privacyPage()));
  app.get("/terms", (_req, res) => res.type("html").send(termsPage()));

  // Used by the host to check the server is up. Fails when the database is unreachable, so the host notices.
  app.get("/health", (_req, res) => {
    const dbUp = mongoose.connection.readyState === 1;
    res.status(dbUp ? 200 : 503).json({ ok: dbUp, db: dbUp ? "connected" : "disconnected", coach: getCoach().name });
  });
  app.use("/api", authRoutes, adminRoutes, nutritionRoutes, workoutRoutes, dailyRoutes, habitRoutes, socialRoutes);
  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
  app.use(errorHandler);

  startCleanup();
  startKeepAlive();

  const server = app.listen(config.port, "0.0.0.0", () => {
    console.log(`[server] LiftIQ API on http://localhost:${config.port}`);
    for (const ip of lanAddresses()) console.log(`[server] On your Wi-Fi: http://${ip}:${config.port}`);
    console.log(`[server] AI coach: ${getCoach().name}`);
  });

  // Hosts send SIGTERM before replacing the server on each deploy: finish requests in progress, then exit.
  // (Without MONGODB_URI, db.ts handles these signals to stop the local database instead.)
  if (config.mongoUri) {
    let stopping = false;
    const stop = (signal: string) => {
      if (stopping) return;
      stopping = true;
      console.log(`[server] ${signal} received - finishing open requests, then stopping`);
      setTimeout(() => process.exit(1), 10_000).unref(); // don't hang forever on a stuck request
      server.close(() => void mongoose.disconnect().finally(() => process.exit(0)));
    };
    process.on("SIGTERM", () => stop("SIGTERM"));
    process.on("SIGINT", () => stop("SIGINT"));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
