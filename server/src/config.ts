import "dotenv/config";

const isProd = process.env.NODE_ENV === "production";

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 4000),
  mongoUri: process.env.MONGODB_URI?.trim() || "",
  jwtSecret: process.env.JWT_SECRET?.trim() || "dev-only-secret-change-me",
  /** "gemini" (free key from Google AI Studio), "anthropic" (paid) or "mock" (rule-based, no key). */
  coachProvider: (process.env.COACH_PROVIDER?.trim() || "mock") as "mock" | "gemini" | "anthropic",
  anthropicKey: process.env.ANTHROPIC_API_KEY?.trim() || "",
  coachModel: process.env.COACH_MODEL?.trim() || "claude-opus-5-5",
  /** AI coach messages per user per 24 hours (the free mock coach is not limited). */
  coachDailyLimit: Number(process.env.COACH_DAILY_LIMIT?.trim() || 30),
  /** Comma-separated browser origins allowed to call the API. Empty = any (the mobile app sends no Origin). */
  corsOrigins: (process.env.CORS_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  /** Photo food logging: "gemini", "anthropic" or "off". Only the photo is sent, never the user's other data. */
  photoProvider: (process.env.PHOTO_PROVIDER?.trim() || "gemini") as "gemini" | "anthropic" | "off",
  geminiKey: process.env.GEMINI_API_KEY?.trim() || "",
  geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash",
  /** Gemini model for the coach. Defaults to the photo model; a "flash-lite" model has higher free limits. */
  coachGeminiModel: process.env.COACH_GEMINI_MODEL?.trim() || process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash",
  /** Free tier: Google may use photos and coach chats to improve its products. Set to false once billing is on. */
  geminiFreeTier: (process.env.GEMINI_FREE_TIER ?? "true").trim() !== "false",
  photoClaudeModel: process.env.PHOTO_CLAUDE_MODEL?.trim() || "claude-opus-5-5",
  photoDailyLimit: Number(process.env.PHOTO_DAILY_LIMIT ?? 20),
  /** Password-reset emails via Resend (https://resend.com). Without a key, codes are printed to the server log. */
  resendKey: process.env.RESEND_API_KEY?.trim() || "",
  emailFrom: process.env.EMAIL_FROM?.trim() || "LiftIQ <no-reply@example.com>",
  /** Alternative to Resend: any SMTP account, e.g. Gmail with an app password. */
  smtpHost: process.env.SMTP_HOST?.trim() || "smtp.gmail.com",
  smtpPort: Number(process.env.SMTP_PORT ?? 465),
  smtpUser: process.env.SMTP_USER?.trim() || "",
  smtpPass: process.env.SMTP_PASS?.replace(/\s/g, "") || "", // Gmail shows app passwords with spaces
  /** Shown on the privacy policy and terms pages (/privacy, /terms) as the contact and grievance address. */
  supportEmail: process.env.SUPPORT_EMAIL?.trim() || "",
  /** Who runs LiftIQ, as named in the privacy policy and terms: your name, or your company's. */
  operatorName: process.env.OPERATOR_NAME?.trim() || "",
  /** Emails allowed to review foods (comma-separated). Kept on the server, so it can't be changed from the app. */
  adminEmails: (process.env.ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
};

// Refuse to start a production server with settings that would make it insecure or lose data.
if (isProd) {
  const problems: string[] = [];
  const secret = process.env.JWT_SECRET?.trim() ?? "";
  if (secret.length < 32 || secret.startsWith("change-me")) problems.push("JWT_SECRET must be set to a random string of at least 32 characters");
  if (!config.mongoUri) problems.push("MONGODB_URI must be set (the built-in local database is for development only)");
  if (!config.resendKey && !(config.smtpUser && config.smtpPass)) problems.push("RESEND_API_KEY or SMTP_USER/SMTP_PASS must be set so password-reset emails can be sent");
  if (!config.supportEmail) problems.push("SUPPORT_EMAIL must be set: the privacy policy and terms pages list it as the contact address");
  if (!config.operatorName) problems.push("OPERATOR_NAME must be set: the privacy policy and terms pages name who runs LiftIQ");
  if (config.coachProvider === "gemini" && !config.geminiKey) problems.push("GEMINI_API_KEY must be set when COACH_PROVIDER=gemini");
  if (config.coachProvider === "anthropic" && !config.anthropicKey) problems.push("ANTHROPIC_API_KEY must be set when COACH_PROVIDER=anthropic");
  if (problems.length) {
    console.error(`[config] Not starting in production:\n - ${problems.join("\n - ")}`);
    process.exit(1);
  }
} else if (!process.env.JWT_SECRET) {
  console.warn("[config] JWT_SECRET not set - using an insecure dev secret. Set it in .env before deploying.");
}
