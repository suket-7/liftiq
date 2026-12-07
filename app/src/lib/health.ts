import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";
import { api } from "./api";
import { localDate, shiftDate } from "./date";

/**
 * Health Connect (Android) and Apple Health (iPhone): reads daily steps, sleep and resting heart rate.
 * Read-only. These native libraries aren't in Expo Go, so they're loaded only in a real app build;
 * everywhere else this reports "not available" instead of crashing.
 */

export type HealthSource = "health_connect" | "apple_health";
export interface HealthDay { date: string; steps?: number; sleepHours?: number; restingHr?: number }

const CONNECTED = "liftiq_health_connected";
const LAST_SYNC = "liftiq_health_last_sync";
const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

export const healthSource: HealthSource | null = Platform.OS === "android" ? "health_connect" : Platform.OS === "ios" ? "apple_health" : null;
export const healthName = Platform.OS === "ios" ? "Apple Health" : "Health Connect";

/* eslint-disable @typescript-eslint/no-require-imports */
function healthConnect(): typeof import("react-native-health-connect") | null {
  if (Platform.OS !== "android" || inExpoGo) return null;
  try { return require("react-native-health-connect"); } catch { return null; }
}
function healthKit(): typeof import("@kingstinct/react-native-healthkit") | null {
  if (Platform.OS !== "ios" || inExpoGo) return null;
  try { return require("@kingstinct/react-native-healthkit"); } catch { return null; }
}
/* eslint-enable @typescript-eslint/no-require-imports */

/** Why health sync can't be used here, or null if it can. */
export async function healthUnavailableReason(): Promise<string | null> {
  if (!healthSource) return "Health sync works in the phone app.";
  if (inExpoGo) return `${healthName} needs the installed LiftIQ app (it doesn't work inside Expo Go).`;
  if (Platform.OS === "android") {
    const hc = healthConnect();
    if (!hc) return "Health Connect isn't available in this build.";
    const status = await hc.getSdkStatus().catch(() => 0);
    if (status !== hc.SdkAvailabilityStatus.SDK_AVAILABLE) return "Install or update Health Connect from the Play Store, then try again.";
    return null;
  }
  const hk = healthKit();
  if (!hk || !hk.isHealthDataAvailable()) return "Apple Health isn't available on this device.";
  return null;
}

/** Asks for permission to read steps, sleep and resting heart rate. Returns whether anything was granted. */
export async function connectHealth(): Promise<boolean> {
  if (Platform.OS === "android") {
    const hc = healthConnect();
    if (!hc || !(await hc.initialize())) return false;
    const granted = await hc.requestPermission([
      { accessType: "read", recordType: "Steps" },
      { accessType: "read", recordType: "SleepSession" },
      { accessType: "read", recordType: "RestingHeartRate" },
    ]);
    const ok = granted.length > 0;
    await AsyncStorage.setItem(CONNECTED, ok ? "1" : "");
    return ok;
  }
  const hk = healthKit();
  if (!hk) return false;
  // iOS never says which types were allowed; reading simply returns nothing for denied ones.
  await hk.requestAuthorization({ toRead: ["HKQuantityTypeIdentifierStepCount", "HKCategoryTypeIdentifierSleepAnalysis", "HKQuantityTypeIdentifierRestingHeartRate"] });
  await AsyncStorage.setItem(CONNECTED, "1");
  return true;
}

export const isHealthConnected = async () => (await AsyncStorage.getItem(CONNECTED)) === "1";
export async function disconnectHealth() { await AsyncStorage.multiRemove([CONNECTED, LAST_SYNC]); }
export async function lastHealthSync() { const v = await AsyncStorage.getItem(LAST_SYNC); return v ? Number(v) : null; }

/** Local midnight at the start of a YYYY-MM-DD day. */
const dayStart = (date: string) => { const [y, m, d] = date.split("-").map(Number); return new Date(y, m - 1, d); };

/** Total hours covered by a set of intervals, counting overlaps once (several apps can record the same night). */
function mergedHours(intervals: [number, number][]) {
  const sorted = intervals.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let total = 0, curStart = -1, curEnd = -1;
  for (const [a, b] of sorted) {
    if (a > curEnd) { if (curEnd > curStart) total += curEnd - curStart; curStart = a; curEnd = b; }
    else curEnd = Math.max(curEnd, b);
  }
  if (curEnd > curStart) total += curEnd - curStart;
  return total / 3_600_000;
}

/** Reads one day. Sleep is the night ending that morning (6 pm the day before to noon). */
async function readDay(date: string): Promise<HealthDay> {
  const start = dayStart(date), end = dayStart(shiftDate(date, 1));
  const nightStart = new Date(start.getTime() - 6 * 3_600_000), nightEnd = new Date(start.getTime() + 12 * 3_600_000);
  const day: HealthDay = { date };

  if (Platform.OS === "android") {
    const hc = healthConnect()!;
    const range = (a: Date, b: Date) => ({ operator: "between" as const, startTime: a.toISOString(), endTime: b.toISOString() });
    const steps = await hc.aggregateRecord({ recordType: "Steps", timeRangeFilter: range(start, end) }).catch(() => null);
    if (steps && steps.COUNT_TOTAL > 0) day.steps = Math.round(steps.COUNT_TOTAL);
    const sleep = await hc.readRecords("SleepSession", { timeRangeFilter: range(nightStart, nightEnd) }).catch(() => null);
    const hours = sleep ? mergedHours(sleep.records.map((r) => [Date.parse(r.startTime), Date.parse(r.endTime)])) : 0;
    if (hours >= 1) day.sleepHours = Math.round(hours * 100) / 100;
    const hr = await hc.aggregateRecord({ recordType: "RestingHeartRate", timeRangeFilter: range(start, end) }).catch(() => null);
    if (hr && hr.BPM_AVG > 0) day.restingHr = Math.round(hr.BPM_AVG);
    return day;
  }

  const hk = healthKit()!;
  const steps = await hk.queryStatisticsForQuantity("HKQuantityTypeIdentifierStepCount", ["cumulativeSum"], { filter: { date: { startDate: start, endDate: end } } }).catch(() => null);
  if (steps?.sumQuantity && steps.sumQuantity.quantity > 0) day.steps = Math.round(steps.sumQuantity.quantity);
  const sleep = await hk.queryCategorySamples("HKCategoryTypeIdentifierSleepAnalysis", { limit: 500, filter: { date: { startDate: nightStart, endDate: nightEnd } } }).catch(() => null);
  // Only time actually asleep (core, deep, REM or unspecified), not "in bed" or "awake".
  const asleep = (sleep ?? []).filter((s) => [1, 3, 4, 5].includes(Number(s.value)));
  const hours = mergedHours(asleep.map((s) => [new Date(s.startDate).getTime(), new Date(s.endDate).getTime()]));
  if (hours >= 1) day.sleepHours = Math.round(hours * 100) / 100;
  const hr = await hk.queryStatisticsForQuantity("HKQuantityTypeIdentifierRestingHeartRate", ["discreteAverage"], { filter: { date: { startDate: start, endDate: end } }, unit: "count/min" }).catch(() => null);
  if (hr?.averageQuantity && hr.averageQuantity.quantity > 0) day.restingHr = Math.round(hr.averageQuantity.quantity);
  return day;
}

/** Reads the last `days` days and sends them to LiftIQ. Returns what was updated. */
export async function syncHealth(days = 7) {
  if (!healthSource || !(await isHealthConnected())) return null;
  if (await healthUnavailableReason()) return null;
  const today = localDate();
  const list: HealthDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = await readDay(shiftDate(today, -i));
    if (d.steps != null || d.sleepHours != null || d.restingHr != null) list.push(d);
  }
  if (!list.length) { await AsyncStorage.setItem(LAST_SYNC, String(Date.now())); return { steps: 0, sleep: 0, restingHr: 0 }; }
  const r = await api<{ updated: { steps: number; sleep: number; restingHr: number } }>("POST", "/health/import", { source: healthSource, days: list });
  await AsyncStorage.setItem(LAST_SYNC, String(Date.now()));
  return r.updated;
}

export { mergedHours as _mergedHoursForTests };
