import { User } from "../models";

const DAY_MS = 24 * 60 * 60 * 1000;
const UNVERIFIED_DAYS = 7;

/**
 * Deletes sign-ups whose email was never confirmed after 7 days. This frees an address someone
 * registered by mistake (or on purpose, with another person's email).
 * Only accounts that never got in are removed: an unverified user can't log in, so `onboarded: false`
 * guarantees there is no logged data. Older accounts made before email verification existed are
 * onboarded, so they are kept.
 */
export async function deleteUnverifiedAccounts() {
  const out = await User.deleteMany({
    emailVerifiedAt: { $exists: false },
    onboarded: { $ne: true },
    createdAt: { $lt: new Date(Date.now() - UNVERIFIED_DAYS * DAY_MS) },
  });
  if (out.deletedCount) console.log(`[cleanup] removed ${out.deletedCount} unverified sign-up(s) older than ${UNVERIFIED_DAYS} days`);
}

/** Runs the cleanup now and every 6 hours. */
export function startCleanup() {
  const run = () => deleteUnverifiedAccounts().catch((e) => console.error("[cleanup] failed:", (e as Error).message));
  void run();
  setInterval(run, DAY_MS / 4).unref();
}
