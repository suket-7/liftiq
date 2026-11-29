import "dotenv/config";

export const config = {
  port: Number(process.env.PORT ?? 4000),
  mongoUri: process.env.MONGODB_URI?.trim() || "",
  jwtSecret: process.env.JWT_SECRET || "dev-only-secret-change-me",
  coachProvider: (process.env.COACH_PROVIDER || "mock") as "mock" | "anthropic",
  anthropicKey: process.env.ANTHROPIC_API_KEY?.trim() || "",
  coachModel: process.env.COACH_MODEL?.trim() || "claude-opus-5-5",
};

if (!process.env.JWT_SECRET) {
  console.warn("[config] JWT_SECRET not set - using an insecure dev secret. Set it in .env before deploying.");
}
