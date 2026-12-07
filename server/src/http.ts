import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config } from "./config";
import { User, type UserDoc } from "./models";
import { isDateStr } from "./services/dates";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { user?: UserDoc }
  }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
    throw new HttpError(400, msg);
  }
  return r.data;
}

export const signToken = (user: { _id: unknown; tokenVersion?: number | null }) =>
  jwt.sign({ sub: String(user._id), ver: user.tokenVersion ?? 0 }, config.jwtSecret, { expiresIn: "60d" });

export async function auth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) throw new HttpError(401, "Not logged in");
  let payload: { sub: string; ver?: number };
  try {
    payload = jwt.verify(token, config.jwtSecret) as { sub: string; ver?: number };
  } catch {
    throw new HttpError(401, "Session expired - please log in again");
  }
  const user = await User.findById(payload.sub).lean<UserDoc>();
  if (!user) throw new HttpError(401, "Account not found");
  if ((payload.ver ?? 0) !== (user.tokenVersion ?? 0)) throw new HttpError(401, "Your password was changed - please log in again");
  req.user = user;
  next();
}

export const me = (req: Request) => req.user!;

export const isAdmin = (user: { email: string }) => config.adminEmails.includes(user.email.toLowerCase());

/** For food-review routes: only emails listed in ADMIN_EMAILS. */
export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user || !isAdmin(req.user)) throw new HttpError(403, "Only reviewers can do this");
  next();
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err && typeof err === "object" && "code" in err && (err as { code: unknown }).code === 11000) {
    return res.status(409).json({ error: "Already exists" });
  }
  // Bad ids in URLs, and body-parser errors (malformed JSON, oversized body), are the client's fault.
  const e = (err ?? {}) as { name?: string; status?: number; expose?: boolean };
  if (e.name === "CastError") return res.status(400).json({ error: "Invalid id" });
  if (e.expose && e.status === 413) return res.status(413).json({ error: "That request is too large" });
  if (e.expose && e.status && e.status >= 400 && e.status < 500) return res.status(e.status).json({ error: "Invalid request" });
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
}

export const dateSchema = z.string().refine(isDateStr, "expected a real date as YYYY-MM-DD");
